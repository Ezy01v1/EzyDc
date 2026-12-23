import { Injectable, NotFoundException } from '@nestjs/common';
import {
  computeChannelPermissions,
  CUSTOM_EMOJI_RE,
  hasPermission,
  type InboxItem,
  MENTION_ROLE_RE,
  MENTION_USER_RE,
  type MessagePreview,
  Permission,
  type ServerOverview,
  type VoiceServerRooms,
} from '@ezydc/shared';
import type { PermissionOverwrite } from '@prisma/client';
import { VoiceService } from '../channels/voice.service';
import { toServerSummary, userPublicSelect } from '../common/mappers';
import { PermissionsService } from '../core/permissions.service';
import { PresenceService } from '../core/presence.service';
import { PrismaService } from '../core/prisma.service';

const INBOX_LIMIT = 40;
const THREAD_LIMIT = 6;
const PREVIEW_CHARS = 180;

/** Resúmenes de solo lectura para la bandeja, la portada de comunidad y las salas. */
@Injectable()
export class OverviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionsService,
    private readonly presence: PresenceService,
    private readonly voice: VoiceService,
  ) {}

  async inbox(me: string): Promise<InboxItem[]> {
    const channelSelect = {
      id: true, type: true, name: true, serverId: true, parentId: true, lastMessageId: true, overwrites: true,
      server: { select: { id: true, name: true } },
      parent: { select: { name: true, overwrites: true } },
    } as const;
    const [dms, channels] = await Promise.all([
      this.prisma.channel.findMany({
        where: { type: { in: ['DM', 'GROUP_DM'] }, lastMessageId: { not: null }, participants: { some: { userId: me, closed: false } } },
        select: { id: true, type: true, name: true, lastMessageId: true, participants: { select: { userId: true, user: { select: userPublicSelect } } } },
        orderBy: { lastMessageId: 'desc' },
        take: INBOX_LIMIT,
      }),
      this.prisma.channel.findMany({
        where: { type: { in: ['TEXT', 'ANNOUNCEMENT', 'THREAD'] }, archived: false, lastMessageId: { not: null }, server: { members: { some: { userId: me } } } },
        select: channelSelect,
        orderBy: { lastMessageId: 'desc' },
        // Margen para los canales que se descarten por permisos.
        take: INBOX_LIMIT * 3,
      }),
    ]);

    const visible = [];
    for (const c of channels) {
      if (visible.length >= INBOX_LIMIT) break;
      if (await this.canRead(me, c.serverId!, c.type === 'THREAD' ? c.parent?.overwrites : c.overwrites)) visible.push(c);
    }
    const rows = [...dms, ...visible].sort((a, b) => (a.lastMessageId! < b.lastMessageId! ? 1 : -1)).slice(0, INBOX_LIMIT);
    const [previews, replies] = await Promise.all([
      this.previews(rows.map((r) => r.lastMessageId!)),
      this.replyCounts(rows.filter((r) => r.type === 'THREAD').map((r) => r.id)),
    ]);

    return rows.flatMap((r): InboxItem[] => {
      const last = previews.get(r.lastMessageId!);
      if (!last) return [];
      const base = { channelId: r.id, type: r.type, name: r.name, last };
      if ('participants' in r) {
        return [{ ...base, serverId: null, serverName: null, parentId: null, parentName: null, replies: null, recipients: r.participants.filter((p) => p.userId !== me).map((p) => p.user) }];
      }
      const thread = r.type === 'THREAD';
      return [{
        ...base,
        serverId: r.serverId,
        serverName: r.server?.name ?? null,
        parentId: thread ? r.parentId : null,
        parentName: thread ? (r.parent?.name ?? null) : null,
        replies: thread ? (replies.get(r.id) ?? 0) : null,
        recipients: [],
      }];
    });
  }

  async server(serverId: string, me: string): Promise<ServerOverview> {
    if (!(await this.perms.getBase(serverId, me))) throw new NotFoundException('Comunidad no encontrada');
    const [channels, members] = await Promise.all([
      this.prisma.channel.findMany({
        where: { serverId, type: { in: ['TEXT', 'ANNOUNCEMENT'] } },
        select: { id: true, name: true, lastMessageId: true, overwrites: true },
      }),
      this.prisma.member.findMany({ where: { serverId }, select: { user: { select: { id: true, status: true } } } }),
    ]);
    const readable = [];
    for (const c of channels) if (await this.canRead(me, serverId, c.overwrites)) readable.push(c);

    const threads = await this.prisma.channel.findMany({
      where: { parentId: { in: readable.map((c) => c.id) }, type: 'THREAD', archived: false },
      select: { id: true, name: true, parentId: true, lastMessageId: true },
      orderBy: { threadLastActiveAt: { sort: 'desc', nulls: 'last' } },
      take: THREAD_LIMIT,
    });
    const [previews, replies, conns] = await Promise.all([
      this.previews([...readable, ...threads].flatMap((c) => (c.lastMessageId ? [c.lastMessageId] : []))),
      this.replyCounts(threads.map((t) => t.id)),
      this.presence.counts(members.map((m) => m.user.id)),
    ]);
    const names = new Map(readable.map((c) => [c.id, c.name]));
    return {
      memberCount: members.length,
      onlineCount: members.filter((m, i) => m.user.id === me || ((conns[i] ?? 0) > 0 && m.user.status !== 'INVISIBLE')).length,
      previews: Object.fromEntries(
        readable.flatMap((c) => {
          const last = c.lastMessageId ? previews.get(c.lastMessageId) : undefined;
          return last ? [[c.id, last]] : [];
        }),
      ),
      threads: threads.map((t) => ({
        id: t.id,
        name: t.name,
        parentId: t.parentId!,
        parentName: names.get(t.parentId!) ?? null,
        lastMessageId: t.lastMessageId,
        replies: replies.get(t.id) ?? 0,
        last: t.lastMessageId ? (previews.get(t.lastMessageId) ?? null) : null,
      })),
    };
  }

  /** Salas de voz visibles en todas las comunidades del usuario, con quién está dentro. */
  async rooms(me: string): Promise<VoiceServerRooms[]> {
    const servers = await this.prisma.server.findMany({
      where: { members: { some: { userId: me } }, channels: { some: { type: 'VOICE' } } },
      select: {
        id: true, name: true, iconUrl: true, ownerId: true,
        channels: { where: { type: 'VOICE' }, select: { id: true, name: true, overwrites: true }, orderBy: { position: 'asc' } },
      },
      orderBy: { createdAt: 'asc' },
    });
    const result: VoiceServerRooms[] = [];
    for (const { channels, ...server } of servers) {
      const rooms = [];
      for (const c of channels) {
        const p = await this.effective(me, server.id, c.overwrites);
        if (p === null || !hasPermission(p, Permission.VIEW_CHANNEL)) continue;
        rooms.push({ channelId: c.id, name: c.name, canConnect: hasPermission(p, Permission.CONNECT), occupants: [] });
      }
      if (rooms.length) result.push({ server: toServerSummary(server), rooms });
    }
    const occupants = await this.voice.occupants(result.flatMap((s) => s.rooms.map((r) => r.channelId)));
    for (const s of result) for (const r of s.rooms) r.occupants = occupants[r.channelId] ?? [];
    return result;
  }

  private async effective(me: string, serverId: string, overwrites: PermissionOverwrite[]): Promise<bigint | null> {
    const base = await this.perms.getBase(serverId, me);
    return base && computeChannelPermissions({ base: base.perms, serverId, userId: me, roleIds: base.roleIds, overwrites });
  }

  private async canRead(me: string, serverId: string, overwrites?: PermissionOverwrite[]): Promise<boolean> {
    if (!overwrites) return false; // hilo huérfano
    const p = await this.effective(me, serverId, overwrites);
    return p !== null && hasPermission(p, Permission.VIEW_CHANNEL) && hasPermission(p, Permission.READ_MESSAGE_HISTORY);
  }

  private async replyCounts(threadIds: string[]): Promise<Map<string, number>> {
    if (!threadIds.length) return new Map();
    const rows = await this.prisma.message.groupBy({ by: ['channelId'], where: { channelId: { in: threadIds } }, _count: { _all: true } });
    return new Map(rows.map((r) => [r.channelId, r._count._all]));
  }

  private async previews(messageIds: string[]): Promise<Map<string, MessagePreview>> {
    if (!messageIds.length) return new Map();
    const rows = await this.prisma.message.findMany({
      where: { id: { in: messageIds } },
      select: {
        id: true, content: true, createdAt: true,
        author: { select: userPublicSelect },
        userMentions: { select: { user: { select: userPublicSelect } } },
        _count: { select: { attachments: true } },
      },
    });
    return new Map(
      rows.map((m) => {
        const names = new Map(m.userMentions.map(({ user }) => [user.id, user.displayName ?? user.username]));
        return [m.id, { id: m.id, author: m.author, text: previewText(m.content, names), attachments: m._count.attachments, createdAt: m.createdAt.toISOString() }];
      }),
    );
  }
}

/** Una línea legible: sin marcas internas de menciones ni de emojis. */
export function previewText(content: string, names: ReadonlyMap<string, string>): string {
  const text = content
    .replace(MENTION_USER_RE, (_, id: string) => '@' + (names.get(id) ?? 'usuario'))
    .replace(MENTION_ROLE_RE, '@rol')
    .replace(CUSTOM_EMOJI_RE, ':$2:')
    .replace(/\s+/g, ' ')
    .trim();
  const chars = [...text];
  return chars.length > PREVIEW_CHARS ? chars.slice(0, PREVIEW_CHARS - 1).join('') + '…' : text;
}
