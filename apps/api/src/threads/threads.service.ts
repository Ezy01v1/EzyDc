import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, type OnModuleInit, type OnModuleDestroy } from '@nestjs/common';
import { hasPermission, Permission, type CreateThreadInput, type ThreadDto } from '@ezydc/shared';
import { Prisma, type Channel } from '@prisma/client';
import { toChannelDto } from '../common/mappers';
import { PermissionsService } from '../core/permissions.service';
import { PrismaService } from '../core/prisma.service';
import { RealtimeService } from '../core/realtime.service';
const INACTIVITY_MS = 24 * 3600_000;
@Injectable()
export class ThreadsService implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private running = false;
  private readonly log = new Logger(ThreadsService.name);
  constructor(private readonly prisma: PrismaService, private readonly perms: PermissionsService, private readonly realtime: RealtimeService) {}
  onModuleInit() { this.timer = setInterval(() => void this.archiveInactive().catch((e) => this.log.warn(e)), 5 * 60_000); this.timer.unref(); }
  onModuleDestroy() { clearInterval(this.timer); }
  private dto(channel: Channel, permissions: bigint): ThreadDto { return { ...toChannelDto(channel), ownerId: channel.ownerId, permissions: permissions.toString() }; }
  async list(parentId: string, userId: string) {
    const { perms, meta } = await this.perms.channelPermissions(parentId, userId);
    await this.perms.assertChannel(parentId, userId, Permission.READ_MESSAGE_HISTORY);
    if (!meta.serverId || !['TEXT', 'ANNOUNCEMENT'].includes(meta.type)) throw new BadRequestException('Este canal no admite hilos');
    const rows = await this.prisma.channel.findMany({ where: { parentId, type: 'THREAD' }, orderBy: [{ archived: 'asc' }, { createdAt: 'desc' }], take: 200 });
    const counts = rows.length ? await this.prisma.message.groupBy({ by: ['channelId'], where: { channelId: { in: rows.map((c) => c.id) } }, _count: { _all: true } }) : [];
    const replies = new Map(counts.map((c) => [c.channelId, c._count._all]));
    return rows.map((c) => ({ ...this.dto(c, perms), replies: replies.get(c.id) ?? 0 }));
  }
  async get(id: string, userId: string) {
    const { perms, meta } = await this.perms.channelPermissions(id, userId);
    await this.perms.assertChannel(id, userId, Permission.READ_MESSAGE_HISTORY);
    if (meta.type !== 'THREAD') throw new NotFoundException('Hilo no encontrado');
    const channel = await this.prisma.channel.findUniqueOrThrow({ where: { id } });
    return this.dto(channel, perms);
  }
  async create(parentId: string, userId: string, input: CreateThreadInput) {
    const parent = await this.perms.assertChannel(parentId, userId, Permission.CREATE_THREADS, Permission.READ_MESSAGE_HISTORY);
    if (!parent.serverId || !['TEXT', 'ANNOUNCEMENT'].includes(parent.type)) throw new BadRequestException('Este canal no admite hilos');
    const message = await this.prisma.message.findFirst({ where: { id: input.messageId, channelId: parentId }, select: { id: true } });
    if (!message) throw new NotFoundException('Mensaje no encontrado');
    let channel: Channel;
    try {
      channel = await this.prisma.channel.create({ data: { parentId, serverId: parent.serverId, type: 'THREAD', name: input.name, ownerId: userId, starterMessageId: message.id, threadLastActiveAt: new Date() } });
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError) || e.code !== 'P2002') throw e;
      channel = await this.prisma.channel.findUniqueOrThrow({ where: { starterMessageId: message.id } });
    }
    await this.perms.invalidateChannel(channel.id);
    const dto = this.dto(channel, (await this.perms.channelPermissions(parentId, userId)).perms);
    await this.perms.emitToChannelViewers(parent, 'CHANNEL_CREATE', toChannelDto(channel));
    return dto;
  }
  async archive(id: string, userId: string, archived: boolean) {
    const thread = await this.get(id, userId);
    if (thread.ownerId !== userId && !hasPermission(BigInt(thread.permissions), Permission.MANAGE_CHANNELS)) throw new ForbiddenException('Solo el creador o un moderador puede archivar o reabrir el hilo');
    const channel = await this.prisma.channel.update({ where: { id }, data: { archived, ...(!archived ? { threadLastActiveAt: new Date() } : {}) } });
    await this.changed(channel);
    return this.dto(channel, BigInt(thread.permissions));
  }
  private async changed(channel: Channel) {
    await this.perms.invalidateChannel(channel.id);
    const meta = await this.perms.getChannelMeta(channel.id);
    if (meta) await this.perms.emitToChannelViewers(meta, 'CHANNEL_UPDATE', toChannelDto(channel));
  }
  async archiveInactive() {
    if (this.running) return;
    this.running = true;
    try {
      const cutoff = new Date(Date.now() - INACTIVITY_MS);
      const idle = { type: 'THREAD' as const, archived: false, threadLastActiveAt: { lt: cutoff } };
      const rows = await this.prisma.channel.findMany({ where: idle, take: 200 });
      for (const channel of rows) {
        const result = await this.prisma.channel.updateMany({ where: { ...idle, id: channel.id, threadLastActiveAt: channel.threadLastActiveAt }, data: { archived: true } });
        if (result.count) await this.changed({ ...channel, archived: true });
      }
    } finally { this.running = false; }
  }
}
