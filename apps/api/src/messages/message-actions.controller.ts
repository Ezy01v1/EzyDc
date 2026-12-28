import { BadRequestException, Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, Put, Post } from '@nestjs/common';
import { IdParam, type MessageReference, type MessageReportDto, Permission } from '@ezydc/shared';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { CurrentUser } from '../auth/decorators';
import { messageInclude, toMessageDto } from '../common/mappers';
import { ZodPipe } from '../common/zod.pipe';
import { PermissionsService } from '../core/permissions.service';
import { PrismaService } from '../core/prisma.service';
import { RealtimeService, room } from '../core/realtime.service';

const Id = new ZodPipe(IdParam);
const ReportInput = z.object({ reason: z.string().trim().min(2).max(512) });
const PinInput = z.object({ pinned: z.boolean() });
const destination = { id: true, channelId: true, content: true, createdAt: true, channel: { select: { type: true, serverId: true, parentId: true } } } as const;

@Controller()
export class MessageActionsController {
  constructor(private readonly db: PrismaService, private readonly perms: PermissionsService, private readonly realtime: RealtimeService) {}

  private reference(row: { id: string; channelId: string; content: string; createdAt: Date; channel: { type: string; serverId: string | null; parentId: string | null } }): MessageReference {
    return {
      id: row.id, channelId: row.channelId, serverId: row.channel.serverId,
      parentId: row.channel.type === 'THREAD' ? row.channel.parentId : null,
      text: row.content.slice(0, 180), createdAt: row.createdAt.toISOString(),
    };
  }

  @Get('channels/:channelId/pins')
  async pins(@Param('channelId', Id) channelId: string, @CurrentUser() me: string) {
    await this.perms.assertChannel(channelId, me, Permission.READ_MESSAGE_HISTORY);
    const rows = await this.db.message.findMany({ where: { channelId, pinned: true }, select: destination, orderBy: { id: 'desc' }, take: 100 });
    return rows.map((row) => this.reference(row));
  }

  @Put('channels/:channelId/messages/:id/pin')
  @HttpCode(204)
  async pin(@Param('channelId', Id) channelId: string, @Param('id', Id) id: string, @CurrentUser() me: string, @Body(new ZodPipe(PinInput)) input: z.infer<typeof PinInput>) {
    await this.perms.assertChannel(channelId, me, Permission.READ_MESSAGE_HISTORY, Permission.MANAGE_MESSAGES);
    const changed = await this.db.message.updateMany({ where: { id, channelId }, data: { pinned: input.pinned } });
    if (!changed.count) throw new NotFoundException('Mensaje no encontrado');
    const row = await this.db.message.findUnique({ where: { id }, include: messageInclude });
    if (row) {
      const { reactions: _reactions, ...patch } = toMessageDto(row);
      this.realtime.emit(room.channel(channelId), 'MESSAGE_UPDATE', patch);
    }
  }

  @Get('users/me/saved-messages')
  async saved(@CurrentUser() me: string) {
    const channels = await this.db.channel.findMany({
      where: { messages: { some: { savedBy: { some: { userId: me } } } } }, select: { id: true },
    });
    const readable = await this.readableChannels(channels, me);
    const rows = await this.db.savedMessage.findMany({
      where: { userId: me, message: { channelId: { in: readable } } },
      orderBy: [{ createdAt: 'desc' }, { messageId: 'desc' }], take: 100,
      select: { message: { select: destination } },
    });
    return rows.map(({ message }) => this.reference(message));
  }

  @Put('users/me/saved-messages/:id')
  @HttpCode(204)
  async save(@Param('id', Id) id: string, @CurrentUser() me: string) {
    const message = await this.db.message.findUnique({ where: { id }, select: { channelId: true } });
    if (!message) throw new NotFoundException('Mensaje no encontrado');
    await this.perms.assertChannel(message.channelId, me, Permission.READ_MESSAGE_HISTORY);
    await this.db.savedMessage.upsert({ where: { userId_messageId: { userId: me, messageId: id } }, create: { userId: me, messageId: id }, update: {} });
  }

  @Delete('users/me/saved-messages/:id')
  @HttpCode(204)
  async unsave(@Param('id', Id) id: string, @CurrentUser() me: string) {
    await this.db.savedMessage.deleteMany({ where: { userId: me, messageId: id } });
  }

  @Post('channels/:channelId/messages/:id/report')
  @HttpCode(204)
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  async report(@Param('channelId', Id) channelId: string, @Param('id', Id) id: string, @CurrentUser() me: string, @Body(new ZodPipe(ReportInput)) input: z.infer<typeof ReportInput>) {
    const meta = await this.perms.assertChannel(channelId, me, Permission.READ_MESSAGE_HISTORY);
    if (!meta.serverId) throw new BadRequestException('Solo se pueden reportar mensajes de una comunidad');
    const message = await this.db.message.findFirst({ where: { id, channelId }, select: { content: true, authorId: true } });
    if (!message) throw new NotFoundException('Mensaje no encontrado');
    if (message.authorId === me) throw new BadRequestException('No puedes reportar tu propio mensaje');
    await this.db.messageReport.upsert({
      where: { reporterId_messageId: { reporterId: me, messageId: id } },
      create: { reporterId: me, messageId: id, channelId, serverId: meta.serverId, reason: input.reason, excerpt: message.content.slice(0, 800) },
      update: {},
    });
  }

  @Get('servers/:serverId/message-reports')
  async reports(@Param('serverId', Id) serverId: string, @CurrentUser() me: string): Promise<MessageReportDto[]> {
    await this.perms.assertServer(serverId, me);
    const candidates = await this.db.channel.findMany({
      where: { serverId, reports: { some: { resolvedAt: null } } }, select: { id: true },
    });
    const visible = await this.readableChannels(candidates, me, Permission.MANAGE_MESSAGES);
    const rows = await this.db.messageReport.findMany({
      where: { serverId, channelId: { in: visible }, resolvedAt: null }, orderBy: { createdAt: 'asc' }, take: 100,
      select: { id: true, channelId: true, messageId: true, reason: true, excerpt: true, createdAt: true, channel: { select: { type: true, parentId: true } } },
    });
    return rows.map(({ channel, createdAt, ...report }) => ({
      ...report, createdAt: createdAt.toISOString(), parentId: channel.type === 'THREAD' ? channel.parentId : null,
    }));
  }

  @Put('servers/:serverId/message-reports/:id/resolve')
  @HttpCode(204)
  async resolve(@Param('serverId', Id) serverId: string, @Param('id', Id) id: string, @CurrentUser() me: string) {
    await this.perms.assertServer(serverId, me);
    const report = await this.db.messageReport.findFirst({ where: { id, serverId }, select: { channelId: true } });
    if (!report) throw new NotFoundException('Reporte no encontrado');
    await this.perms.assertChannel(report.channelId, me, Permission.READ_MESSAGE_HISTORY, Permission.MANAGE_MESSAGES);
    await this.db.$transaction(async (tx) => {
      const result = await tx.messageReport.updateMany({ where: { id, serverId, resolvedAt: null }, data: { resolvedAt: new Date() } });
      if (result.count) await tx.auditLog.create({ data: { serverId, actorId: me, action: 'REPORT_RESOLVED' } });
    });
  }

  private async readableChannels(channels: { id: string }[], me: string, ...flags: bigint[]) {
    const accessible = await Promise.all(channels.map(async ({ id }) =>
      (await this.perms.assertChannel(id, me, Permission.READ_MESSAGE_HISTORY, ...flags).catch(() => null)) ? id : null));
    return accessible.filter((id): id is string => id !== null);
  }
}
