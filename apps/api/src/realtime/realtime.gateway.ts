import { Logger, type OnModuleDestroy } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  type OnGatewayConnection,
  type OnGatewayDisconnect,
  type OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import {
  ChannelSubscribeInput,
  hasPermission,
  Permission,
  type PresenceStatus,
  type ServerToClientEvents,
} from '@ezydc/shared';
import type { Server, Socket } from 'socket.io';
import { PermissionsService } from '../core/permissions.service';
import { PrismaService } from '../core/prisma.service';
import { RealtimeService, room } from '../core/realtime.service';
import { MetricsService } from '../metrics/metrics.service';
import { PresenceService } from '../core/presence.service';

interface SocketData {
  userId: string;
  sessionId: string;
  username: string;
  serverIds: string[];
  status: PresenceStatus;
  lastTyping: number;
  subscriptions: Partial<Record<'main' | 'thread', string>>;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyEvents = Record<string, (...args: any[]) => void>;
type AppSocket = Socket<AnyEvents, AnyEvents, AnyEvents, SocketData>;

const TYPING_THROTTLE_MS = 3_000;

@WebSocketGateway()
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect, OnModuleDestroy {
  private readonly log = new Logger(RealtimeGateway.name);

  private timer?: ReturnType<typeof setInterval>;
  private readonly connected = new Map<string, AppSocket>();

  onModuleDestroy() { clearInterval(this.timer); }

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly perms: PermissionsService,
    private readonly realtime: RealtimeService,
    private readonly presence: PresenceService,
    private readonly metrics: MetricsService,
  ) {}

  afterInit(server: Server): void {
    this.realtime.server = server;
    this.timer = setInterval(() => {
      void Promise.all([...this.connected.values()].map((s) => this.presence.update(s.data.userId, s.id))).catch((e) => this.log.warn(e));
    }, 30_000);
    this.timer.unref();
    // Autenticación en el handshake con el token efímero (audiencia "ws").
    server.use(async (socket, next) => {
      const token: unknown = socket.handshake.auth?.token;
      if (typeof token !== 'string') return next(new Error('unauthorized'));
      try {
        const payload = this.jwt.verify<{ sub: string; sid: string }>(token, { audience: 'ws' });
        if (!payload.sid) return next(new Error('unauthorized'));
        const session = await this.prisma.session.findUnique({ where: { id: payload.sid } });
        if (!session || session.userId !== payload.sub || session.revokedAt || session.expiresAt <= new Date()) return next(new Error('unauthorized'));
        (socket.data as Partial<SocketData>).userId = payload.sub;
        (socket.data as Partial<SocketData>).sessionId = payload.sid;
        next();
      } catch {
        next(new Error('unauthorized'));
      }
    });
  }

  async handleConnection(socket: AppSocket): Promise<void> {
    this.metrics.wsConnections++;
    const { userId } = socket.data;
    try {
      const [user, memberships] = await Promise.all([
        this.prisma.user.findUnique({ where: { id: userId }, select: { username: true, status: true } }),
        this.prisma.member.findMany({ where: { userId }, select: { serverId: true } }),
      ]);
      if (!user) return void socket.disconnect(true);

      socket.data.username = user.username;
      socket.data.serverIds = memberships.map((m) => m.serverId);
      socket.data.status = user.status === 'INVISIBLE' ? 'OFFLINE' : user.status;
      socket.data.lastTyping = 0;
      socket.data.subscriptions = {};
      await socket.join([room.user(userId), `session:${socket.data.sessionId}`, ...socket.data.serverIds.map(room.server)]);

      // Presencia: contador de conexiones (varias pestañas/dispositivos). 0→1 = en línea.
      const n = await this.presence.update(userId, socket.id);
      this.connected.set(socket.id, socket);
      if (!socket.connected) { this.connected.delete(socket.id); await this.presence.update(userId, socket.id, true); return; }
      if (n === 1 && socket.data.status !== 'OFFLINE') await this.broadcastPresence(socket, socket.data.status);
    } catch (e) {
      this.log.error(e);
      socket.disconnect(true);
    }
  }

  async handleDisconnect(socket: AppSocket): Promise<void> {
    this.metrics.wsConnections--;
    this.connected.delete(socket.id);
    const { userId } = socket.data;
    if (!userId || !socket.data.serverIds) return;
    const n = await this.presence.update(userId, socket.id, true);
    if (n <= 0) {
      await this.broadcastPresence(socket, 'OFFLINE');
    }
  }

  /** Solo el canal visible: abandona el anterior y entra en el nuevo (si tiene VIEW_CHANNEL). */
  @SubscribeMessage('channel:subscribe')
  async subscribe(@ConnectedSocket() socket: AppSocket, @MessageBody() body: unknown): Promise<{ ok: boolean }> {
    const parsed = ChannelSubscribeInput.safeParse(body);
    if (!parsed.success) return { ok: false };
    const { channelId } = parsed.data;
    try {
      const { perms } = await this.perms.channelPermissions(channelId, socket.data.userId);
      if (!hasPermission(perms, Permission.VIEW_CHANNEL)) return { ok: false };
    } catch {
      return { ok: false };
    }
    const slot = parsed.data.slot ?? 'main';
    const previous = socket.data.subscriptions?.[slot];
    socket.data.subscriptions ??= {};
    socket.data.subscriptions[slot] = channelId;
    if (previous && previous !== channelId && !Object.values(socket.data.subscriptions).includes(previous)) await socket.leave(room.channel(previous));
    await socket.join(room.channel(channelId));
    return { ok: true };
  }

  @SubscribeMessage('channel:unsubscribe')
  async unsubscribe(@ConnectedSocket() socket: AppSocket, @MessageBody() body: unknown): Promise<void> {
    const parsed = ChannelSubscribeInput.safeParse(body);
    if (parsed.success) {
      if (socket.data.subscriptions) for (const slot of ['main', 'thread'] as const) if (socket.data.subscriptions[slot] === parsed.data.channelId) delete socket.data.subscriptions[slot];
      await socket.leave(room.channel(parsed.data.channelId));
    }
  }

  /** "Está escribiendo…": limitado a 1 evento / 3 s por socket y solo en el canal suscrito. */
  @SubscribeMessage('typing:start')
  typing(@ConnectedSocket() socket: AppSocket, @MessageBody() body: unknown): void {
    const parsed = ChannelSubscribeInput.safeParse(body);
    if (!parsed.success) return;
    const now = Date.now();
    if (now - socket.data.lastTyping < TYPING_THROTTLE_MS) return;
    const ch = room.channel(parsed.data.channelId);
    if (!socket.rooms.has(ch)) return; // ya se validó VIEW_CHANNEL al suscribirse
    socket.data.lastTyping = now;
    const payload: Parameters<ServerToClientEvents['TYPING_START']>[0] = {
      channelId: parsed.data.channelId,
      userId: socket.data.userId,
      username: socket.data.username,
    };
    socket.to(ch).emit('TYPING_START', payload);
  }

  @SubscribeMessage('sys:ping')
  ping(): { t: number } {
    return { t: Date.now() };
  }

  private async broadcastPresence(socket: AppSocket, status: PresenceStatus): Promise<void> {
    const memberships = await this.prisma.member.findMany({ where: { userId: socket.data.userId }, select: { serverId: true } });
    const rooms = memberships.map((m) => room.server(m.serverId));
    if (rooms.length) {
      this.realtime.server?.to(rooms).emit('PRESENCE_UPDATE', { userId: socket.data.userId, status });
    }
  }
}
