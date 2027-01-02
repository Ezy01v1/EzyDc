import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  CALL_TEXT,
  type CallOutcome,
  type CreateMessageInput,
  hasPermission,
  type MessageDto,
  type MessageQuery,
  Permission,
  type RequestUploadsInput,
  type UpdateMessageInput,
  type UploadTicket,
} from '@ezydc/shared';
import { messageInclude, toMessageDto } from '../common/mappers';
import { PermissionsService } from '../core/permissions.service';
import { PrismaService } from '../core/prisma.service';
import { RealtimeService, room } from '../core/realtime.service';
import { ReadStatesService } from '../notifications/read-states.service';
import { StorageService } from '../storage/storage.service';
import { type PendingUpload, safeFilename, UploadsService } from '../storage/uploads.service';
import { PreviewsService } from '../previews/previews.service';
import { PushService } from '../push/push.service';
import { MessageRulesService } from '../moderation/message-rules.service';
import { MentionsService } from './mentions.service';
import { ReactionsService } from './reactions.service';

const TEXT_TYPES = new Set(['TEXT', 'ANNOUNCEMENT', 'VOICE', 'DM', 'GROUP_DM', 'THREAD']);

@Injectable()
export class MessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionsService,
    private readonly realtime: RealtimeService,
    private readonly mentions: MentionsService,
    private readonly readStates: ReadStatesService,
    private readonly reactions: ReactionsService,
    private readonly uploads: UploadsService,
    private readonly storage: StorageService,
    private readonly previews: PreviewsService,
    private readonly push: PushService,
    private readonly rules: MessageRulesService,
  ) {}

  /** Paso 1 de un adjunto: URLs firmadas para subir directo a R2 (paso 2: el navegador sube; paso 3: create()). */
  async requestUploads(channelId: string, userId: string, input: RequestUploadsInput): Promise<UploadTicket[]> {
    const { meta } = await this.perms.channelPermissions(channelId, userId);
    await this.perms.assertChannel(channelId, userId, meta.type === 'THREAD' ? Permission.SEND_MESSAGES_IN_THREADS : Permission.SEND_MESSAGES, Permission.ATTACH_FILES);
    if (meta.archived) throw new BadRequestException('El hilo está archivado');
    return Promise.all(
      input.files.map((f) => this.uploads.issue(userId, `ch:${channelId}`, (id) => `att/${channelId}/${id}/${safeFilename(f.filename)}`, f)),
    );
  }

  private async withReactions(rows: Parameters<typeof toMessageDto>[0][], userId: string): Promise<MessageDto[]> {
    const reactions = await this.reactions.forMessages(rows.map((m) => m.id), userId);
    return rows.map((m) => toMessageDto(m, undefined, reactions.get(m.id)));
  }

  /**
   * Historial por cursor. Devuelve SIEMPRE orden ascendente (antiguo → nuevo).
   *  - sin cursor: los últimos `limit`
   *  - before: página anterior (scroll hacia arriba)
   *  - after: mensajes nuevos (sincronización tras reconexión)
   * Usa el índice (channel_id, id DESC): coste constante a cualquier profundidad.
   */
  async list(channelId: string, userId: string, q: MessageQuery): Promise<MessageDto[]> {
    await this.perms.assertChannel(channelId, userId, Permission.READ_MESSAGE_HISTORY);
    if (q.around) {
      const id = q.around;
      const take = Math.floor((q.limit - 1) / 2);
      const [target, previous, following] = await this.prisma.$transaction([
        this.prisma.message.findFirst({ where: { channelId, id }, include: messageInclude }),
        this.prisma.message.findMany({ where: { channelId, id: { lt: id } }, orderBy: { id: 'desc' }, take, include: messageInclude }),
        this.prisma.message.findMany({ where: { channelId, id: { gt: id } }, orderBy: { id: 'asc' }, take: q.limit - 1 - take, include: messageInclude }),
      ]);
      if (!target) throw new NotFoundException('Mensaje no encontrado');
      return this.withReactions([...previous.reverse(), target, ...following], userId);
    }
    if (q.after) {
      const rows = await this.prisma.message.findMany({
        where: { channelId, id: { gt: q.after } },
        orderBy: { id: 'asc' },
        take: q.limit,
        include: messageInclude,
      });
      return this.withReactions(rows, userId);
    }
    const rows = await this.prisma.message.findMany({
      where: { channelId, ...(q.before ? { id: { lt: q.before } } : {}) },
      orderBy: { id: 'desc' },
      take: q.limit,
      include: messageInclude,
    });
    return this.withReactions(rows.reverse(), userId);
  }

  async create(channelId: string, userId: string, input: CreateMessageInput): Promise<MessageDto> {
    const { perms, meta } = await this.perms.channelPermissions(channelId, userId);
    if (!hasPermission(perms, Permission.VIEW_CHANNEL)) throw new NotFoundException('Canal no encontrado');
    if (!hasPermission(perms, meta.type === 'THREAD' ? Permission.SEND_MESSAGES_IN_THREADS : Permission.SEND_MESSAGES)) throw new ForbiddenException('Permisos insuficientes');
    if (meta.archived) throw new BadRequestException('El hilo está archivado');
    if (!TEXT_TYPES.has(meta.type)) throw new BadRequestException('Este canal no admite mensajes');
    if (meta.type === 'DM') {
      const participants = await this.prisma.dmParticipant.findMany({ where: { channelId, userId: { not: userId } }, select: { userId: true } });
      const ids = participants.map((p) => p.userId);
      const blocked = await this.prisma.relationship.count({ where: { type: 'BLOCKED', OR: [{ userId, targetId: { in: ids } }, { targetId: userId, userId: { in: ids } }] } });
      if (blocked) throw new ForbiddenException('No puedes enviar mensajes a esta conversación');
    }
    await this.validateEmojis(input.content, meta.serverId, userId, perms);
    await this.rules.checkWords(meta.serverId, perms, input.content);

    let replyAuthorId: string | null = null;
    if (input.replyToId) {
      const target = await this.prisma.message.findFirst({
        where: { id: input.replyToId, channelId },
        select: { authorId: true },
      });
      if (!target) throw new BadRequestException('El mensaje al que respondes no existe');
      replyAuthorId = target.authorId;
    }

    if (input.attachments.length && !hasPermission(perms, Permission.ATTACH_FILES)) {
      throw new ForbiddenException('No puedes adjuntar archivos aquí');
    }
    // Lo último antes de consumir nada: un mensaje rechazado no gasta el turno del modo lento.
    await this.rules.checkSlowmode(meta, userId, perms);
    // Cada vale es de un solo uso y se verifica contra R2 (existe y pesa lo autorizado).
    const files: (PendingUpload & { width?: number; height?: number })[] = [];
    for (const a of input.attachments) {
      const p = await this.uploads.consume(userId, `ch:${channelId}`, a.uploadId);
      const isMedia = p.contentType.startsWith('image/') || p.contentType.startsWith('video/');
      files.push({ ...p, ...(isMedia ? { width: a.width, height: a.height } : {}) });
    }

    const mentions = await this.mentions.resolve(meta, userId, perms, input.content, replyAuthorId);
    const isDm = !meta.serverId;

    const msg = await this.prisma.$transaction(async (tx) => {
      if (meta.type === 'THREAD') {
        const rows = await tx.$queryRaw<{ archived: boolean }[]>`SELECT archived FROM channels WHERE id = ${channelId}::uuid FOR UPDATE`;
        if (!rows.length || rows[0].archived) throw new BadRequestException('El hilo está archivado');
      }
      const m = await tx.message.create({
        data: {
          channelId,
          authorId: userId,
          content: input.content,
          type: input.replyToId ? 'REPLY' : 'DEFAULT',
          replyToId: input.replyToId,
          mentionEveryone: mentions.everyone,
          userMentions: { create: mentions.userIds.map((id) => ({ userId: id })) },
          roleMentions: { create: mentions.roleIds.map((id) => ({ roleId: id })) },
          attachments: {
            create: files.map((f) => ({
              url: this.storage.publicUrl(f.key),
              filename: f.filename,
              contentType: f.contentType,
              size: f.size,
              width: f.width ?? null,
              height: f.height ?? null,
            })),
          },
        },
        include: messageInclude,
      });
      await tx.channel.update({ where: { id: channelId }, data: { lastMessageId: m.id, ...(meta.type === 'THREAD' ? { threadLastActiveAt: new Date() } : {}) } });
      // Lo que escribes lo has leído: el autor no ve su propio mensaje como "no leído".
      await this.readStates.markRead(tx, userId, channelId, m.id);
      // Un DM cerrado reaparece en la lista de los destinatarios al recibir un mensaje.
      if (isDm) await tx.dmParticipant.updateMany({ where: { channelId, closed: true }, data: { closed: false } });
      return m;
    });

    const dto = toMessageDto(msg, input.nonce);
    this.previews.schedule(msg.id, channelId, input.content);
    // Payload completo solo a quien está mirando el canal…
    this.realtime.emit(room.channel(channelId), 'MESSAGE_CREATE', dto);
    // …y un aviso de pocos bytes al resto que PUEDA verlo (no leídos).
    const activity = { serverId: meta.serverId, channelId, messageId: msg.id, authorId: userId };
    if (meta.serverId) {
      await this.perms.emitToChannelViewers(meta, 'CHANNEL_ACTIVITY', activity);
    } else {
      const participants = await this.prisma.dmParticipant.findMany({ where: { channelId }, select: { userId: true } });
      this.realtime.emit(participants.map((p) => room.user(p.userId)), 'CHANNEL_ACTIVITY', activity);
    }
    if (mentions.notify.length) {
      await this.readStates.incrementMentions(channelId, mentions.notify);
      this.realtime.emit(mentions.notify.map(room.user), 'MENTION_CREATE', {
        serverId: meta.serverId,
        channelId,
        messageId: msg.id,
      });
      void this.sendNotice(dto, meta.serverId, mentions.notify).catch(() => {});
    }
    return dto;
  }

  /** Deja constancia en el chat de una llamada que no se contestó. */
  async recordCall(channelId: string, callerId: string, calleeId: string, outcome: CallOutcome, notify: boolean): Promise<void> {
    const msg = await this.prisma.$transaction(async (tx) => {
      const m = await tx.message.create({ data: { channelId, authorId: callerId, type: 'CALL', content: CALL_TEXT[outcome] }, include: messageInclude });
      await tx.channel.update({ where: { id: channelId }, data: { lastMessageId: m.id } });
      await this.readStates.markRead(tx, callerId, channelId, m.id);
      // Quien la rechazó ya sabe que le llamaron.
      if (!notify) await this.readStates.markRead(tx, calleeId, channelId, m.id);
      await tx.dmParticipant.updateMany({ where: { channelId, closed: true }, data: { closed: false } });
      return m;
    });
    const dto = toMessageDto(msg);
    this.realtime.emit(room.channel(channelId), 'MESSAGE_CREATE', dto);
    this.realtime.emit([room.user(callerId), room.user(calleeId)], 'CHANNEL_ACTIVITY', { serverId: null, channelId, messageId: msg.id, authorId: callerId });
    if (!notify) {
      this.realtime.emit(room.user(calleeId), 'CHANNEL_ACK', { channelId, messageId: msg.id });
      return;
    }
    await this.readStates.incrementMentions(channelId, [calleeId]);
    this.realtime.emit(room.user(calleeId), 'MENTION_CREATE', { serverId: null, channelId, messageId: msg.id });
    void this.sendNotice(dto, null, [calleeId]).catch(() => {});
  }

  /** Texto legible para la notificación: menciones con nombre, emojis como :nombre:, sin markdown. */
  private async sendNotice(m: MessageDto, serverId: string | null, userIds: string[]): Promise<void> {
    const ch = await this.prisma.channel.findUnique({
      where: { id: m.channelId },
      select: { name: true, type: true, parentId: true, server: { select: { name: true } } },
    });
    const author = m.author?.displayName ?? m.author?.username ?? 'Alguien';
    let body = m.content
      .replace(/<@([0-9a-f-]{36})>/g, (_, id: string) => {
        const u = m.mentions.find((x) => x.id === id);
        return `@${u?.displayName ?? u?.username ?? 'usuario'}`;
      })
      .replace(/<@&[0-9a-f-]{36}>/g, '@rol')
      .replace(/<a?:(\w+):[0-9a-f-]{36}>/g, ':$1:')
      .replace(/[*_~`>]/g, '')
      .trim();
    if (!body) body = m.attachments.length ? `📎 ${m.attachments.length > 1 ? `${m.attachments.length} archivos` : m.attachments[0]!.filename}` : '';
    if (body.length > 140) body = `${body.slice(0, 139)}…`;
    const title = serverId
      ? `${author} en #${ch?.name ?? 'canal'}${ch?.server ? ` · ${ch.server.name}` : ''}`
      : ch?.type === 'GROUP_DM'
        ? `${author} en ${ch.name ?? 'un grupo'}`
        : author;
    const url = ch?.type === 'THREAD' && ch.parentId ? `/channels/${serverId}/${ch.parentId}?thread=${m.channelId}&at=${m.id}` : `/channels/${serverId ?? '@me'}/${m.channelId}?at=${m.id}`;
    this.realtime.emit(userIds.map(room.user), 'NOTICE', { serverId, channelId: m.channelId, title, body, url });
    // Push solo a quien no tiene la app abierta (lo decide PushService).
    this.push.notify(userIds, { channelId: m.channelId, serverId }, {
      title,
      body,
      url,
      tag: m.channelId,
      icon: m.author?.avatarUrl ?? undefined,
    });
  }

  async update(channelId: string, messageId: string, userId: string, input: UpdateMessageInput): Promise<MessageDto> {
    const { perms, meta } = await this.perms.channelPermissions(channelId, userId);
    if (!hasPermission(perms, Permission.VIEW_CHANNEL)) throw new NotFoundException('Canal no encontrado');
    const existing = await this.prisma.message.findFirst({
      where: { id: messageId, channelId },
      select: { authorId: true, embeds: true, type: true },
    });
    if (!existing) throw new NotFoundException('Mensaje no encontrado');
    if (existing.authorId !== userId) throw new ForbiddenException('Solo puedes editar tus mensajes');
    if (existing.type === 'CALL') throw new BadRequestException('El registro de una llamada no se puede editar');
    await this.validateEmojis(input.content, meta.serverId, userId, perms);
    await this.rules.checkWords(meta.serverId, perms, input.content);

    // Al editar se recalculan las menciones guardadas, pero NO se vuelve a notificar.
    const mentions = await this.mentions.resolve(meta, userId, perms, input.content);
    const m = await this.prisma.message.update({
      where: { id: messageId },
      data: {
        content: input.content,
        editedAt: new Date(),
        mentionEveryone: mentions.everyone,
        userMentions: { deleteMany: {}, create: mentions.userIds.map((id) => ({ userId: id })) },
        roleMentions: { deleteMany: {}, create: mentions.roleIds.map((id) => ({ roleId: id })) },
      },
      include: messageInclude,
    });
    // Sin "reactions": `me` depende de quién lo recibe; el cliente conserva las suyas.
    const { reactions: _omit, ...update } = toMessageDto(m);
    this.previews.schedule(m.id, channelId, input.content, update.embeds);
    this.realtime.emit(room.channel(channelId), 'MESSAGE_UPDATE', update);
    const own = await this.reactions.forMessages([m.id], userId);
    return { ...update, reactions: own.get(m.id) ?? [] };
  }

  private async validateEmojis(content: string, serverId: string | null, userId: string, perms: bigint): Promise<void> {
    const ids = [...new Set([...content.matchAll(/<a?:\w+:([0-9a-f-]{36})>/gi)].map((m) => m[1]!))];
    if (!ids.length) return;
    const emojis = await this.prisma.emoji.findMany({ where: { id: { in: ids } }, select: { serverId: true } });
    if (emojis.length !== ids.length) throw new BadRequestException('Emoji desconocido');
    for (const source of new Set(emojis.map((e) => e.serverId))) {
      if (source === serverId) continue;
      if (serverId && !hasPermission(perms, Permission.USE_EXTERNAL_EMOJIS)) throw new ForbiddenException('No puedes usar emojis de otros servidores aquí');
      if (!(await this.perms.getBase(source, userId))) throw new ForbiddenException('No tienes acceso a ese emoji');
    }
  }

  async recentMentions(userId: string, q: MessageQuery) {
    const roles = await this.prisma.memberRole.findMany({ where: { userId }, select: { roleId: true } });
    const rows = await this.prisma.message.findMany({
      where: {
        ...(q.before ? { id: { lt: q.before } } : {}), authorId: { not: userId },
        OR: [
          { userMentions: { some: { userId } } },
          { roleMentions: { some: { roleId: { in: roles.map((r) => r.roleId) } } } },
          { mentionEveryone: true, channel: { server: { members: { some: { userId } } } } },
          { replyTo: { authorId: userId } },
        ],
      }, orderBy: { id: 'desc' }, take: q.limit, include: { ...messageInclude, channel: { select: { serverId: true, name: true, type: true, parentId: true } } },
    });
    const items = [];
    for (const m of rows) {
      try {
        await this.perms.assertChannel(m.channelId, userId, Permission.READ_MESSAGE_HISTORY);
        items.push({ message: toMessageDto(m), serverId: m.channel.serverId, channelName: m.channel.name, channelType: m.channel.type, parentId: m.channel.type === 'THREAD' ? m.channel.parentId : null });
      } catch (e) { if (!(e instanceof NotFoundException) && !(e instanceof ForbiddenException)) throw e; }
    }
    return { items, next: rows.length === q.limit ? rows[rows.length - 1]?.id : null };
  }

  async remove(channelId: string, messageId: string, userId: string): Promise<void> {
    const { perms } = await this.perms.channelPermissions(channelId, userId);
    if (!hasPermission(perms, Permission.VIEW_CHANNEL)) throw new NotFoundException('Canal no encontrado');
    const existing = await this.prisma.message.findFirst({
      where: { id: messageId, channelId },
      select: { authorId: true, attachments: { select: { url: true } } },
    });
    if (!existing) throw new NotFoundException('Mensaje no encontrado');
    if (existing.authorId !== userId && !hasPermission(perms, Permission.MANAGE_MESSAGES)) {
      throw new ForbiddenException('Permisos insuficientes');
    }
    await this.prisma.message.delete({ where: { id: messageId } });
    this.storage.deleteKeys(existing.attachments.map((a) => this.storage.keyFromUrl(a.url)).filter((k): k is string => !!k));
    this.realtime.emit(room.channel(channelId), 'MESSAGE_DELETE', { id: messageId, channelId });
  }
}
