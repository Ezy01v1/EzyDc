import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { CreateDmInput, DmChannelDto, PresenceStatus, UserPublic } from '@ezydc/shared';
import type { Prisma } from '@prisma/client';
import { toChannelDto, toUserPublic, userPublicSelect } from '../common/mappers';
import { PresenceService } from '../core/presence.service';
import { PrismaService } from '../core/prisma.service';
import { RealtimeService, room } from '../core/realtime.service';

const MAX_GROUP = 10;

const dmInclude = {
  participants: { select: { userId: true, closed: true, user: { select: userPublicSelect } } },
} satisfies Prisma.ChannelInclude;
type DmRow = Prisma.ChannelGetPayload<{ include: typeof dmInclude }>;

function toDmDto(c: DmRow, me: string): DmChannelDto {
  return {
    ...toChannelDto(c),
    ownerId: c.ownerId,
    recipients: c.participants.filter((p) => p.userId !== me).map((p) => toUserPublic(p.user)),
  };
}

/**
 * Mensajes directos (1:1) y grupos privados (hasta 10 personas).
 * Anti-spam: solo puedes escribir a quien comparte al menos un servidor contigo.
 */
@Injectable()
export class DmsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
    private readonly presence: PresenceService,
  ) {}

  async list(me: string): Promise<DmChannelDto[]> {
    const rows = await this.prisma.channel.findMany({
      where: { type: { in: ['DM', 'GROUP_DM'] }, participants: { some: { userId: me, closed: false } } },
      include: { participants: { select: { userId: true, closed: true, user: { select: { ...userPublicSelect, status: true } } } } },
      orderBy: [{ lastMessageId: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
      take: 100,
    });
    const others = [...new Map(rows.flatMap((r) => r.participants).filter((p) => p.userId !== me).map((p) => [p.userId, p.user.status])).entries()];
    const conns = await this.presence.counts(others.map(([id]) => id));
    const presence = new Map(others.map(([id, status], i): [string, PresenceStatus] => [id, (conns[i] ?? 0) > 0 && status !== 'INVISIBLE' ? status : 'OFFLINE']));
    return rows.map((r) => {
      const dto = toDmDto(r, me);
      return { ...dto, presence: Object.fromEntries(dto.recipients.map((u) => [u.id, presence.get(u.id) ?? 'OFFLINE'])) };
    });
  }

  async create(me: string, input: CreateDmInput): Promise<DmChannelDto> {
    const ids = [...new Set(input.recipientIds)].filter((id) => id !== me);
    if (ids.length === 0) throw new BadRequestException('Elige al menos a otra persona');
    await this.assertShareServer(me, ids);

    if (ids.length === 1) {
      const other = ids[0]!;
      const existing = await this.prisma.channel.findFirst({
        where: { type: 'DM', AND: [{ participants: { some: { userId: me } } }, { participants: { some: { userId: other } } }] },
        include: dmInclude,
      });
      if (existing) {
        await this.prisma.dmParticipant.update({ where: { channelId_userId: { channelId: existing.id, userId: me } }, data: { closed: false } });
        return toDmDto(existing, me);
      }
    }

    const isGroup = ids.length > 1;
    const ch = await this.prisma.channel.create({
      data: {
        type: isGroup ? 'GROUP_DM' : 'DM',
        ownerId: isGroup ? me : null,
        name: isGroup ? (input.name ?? null) : null,
        participants: { create: [me, ...ids].map((userId) => ({ userId })) },
      },
      include: dmInclude,
    });
    // Los grupos aparecen al momento; un DM 1:1 aparece al otro con el primer mensaje.
    if (isGroup) this.realtime.emit(ids.map(room.user), 'DM_CHANNELS_UPDATE', { channelId: ch.id });
    return toDmDto(ch, me);
  }

  async addRecipient(me: string, channelId: string, userId: string): Promise<DmChannelDto> {
    const ch = await this.getGroup(channelId, me);
    if (ch.participants.some((p) => p.userId === userId)) return toDmDto(ch, me);
    if (ch.participants.length >= MAX_GROUP) throw new BadRequestException(`Un grupo admite como máximo ${MAX_GROUP} personas`);
    await this.assertShareServer(me, [userId]);
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM channels WHERE id = ${channelId}::uuid FOR UPDATE`;
      const participants = await tx.dmParticipant.findMany({ where: { channelId }, select: { userId: true } });
      if (!participants.some((p) => p.userId === me)) throw new NotFoundException('Conversación no encontrada');
      if (participants.some((p) => p.userId === userId)) return;
      if (participants.length >= MAX_GROUP) throw new BadRequestException(`Un grupo admite como máximo ${MAX_GROUP} personas`);
      await tx.dmParticipant.create({ data: { channelId, userId } });
    });
    const updated = await this.prisma.channel.findUniqueOrThrow({ where: { id: channelId }, include: dmInclude });
    this.realtime.emit(updated.participants.map((p) => room.user(p.userId)), 'DM_CHANNELS_UPDATE', { channelId });
    return toDmDto(updated, me);
  }

  /** DM 1:1 → se oculta (closed). Grupo → sales; si eras el dueño, pasa al siguiente; si no queda nadie, se borra. */
  async leave(me: string, channelId: string): Promise<void> {
    const ch = await this.prisma.channel.findFirst({
      where: { id: channelId, type: { in: ['DM', 'GROUP_DM'] }, participants: { some: { userId: me } } },
      include: dmInclude,
    });
    if (!ch) throw new NotFoundException('Conversación no encontrada');

    if (ch.type === 'DM') {
      await this.prisma.dmParticipant.update({ where: { channelId_userId: { channelId, userId: me } }, data: { closed: true } });
      this.realtime.emit(room.user(me), 'DM_CHANNELS_UPDATE', { channelId });
      return;
    }
    const rest = ch.participants.filter((p) => p.userId !== me);
    if (rest.length === 0) {
      await this.prisma.channel.delete({ where: { id: channelId } });
    } else {
      await this.prisma.$transaction([
        this.prisma.dmParticipant.delete({ where: { channelId_userId: { channelId, userId: me } } }),
        ...(ch.ownerId === me ? [this.prisma.channel.update({ where: { id: channelId }, data: { ownerId: rest[0]!.userId } })] : []),
      ]);
    }
    this.realtime.leaveRooms(me, [room.channel(channelId)]);
    this.realtime.emit([me, ...rest.map((p) => p.userId)].map(room.user), 'DM_CHANNELS_UPDATE', { channelId });
  }

  /** Personas con las que compartes servidor (para iniciar DMs). */
  async contacts(me: string): Promise<UserPublic[]> {
    const blocked = await this.prisma.relationship.findMany({ where: { type: 'BLOCKED', OR: [{ userId: me }, { targetId: me }] }, select: { userId: true, targetId: true } });
    return this.prisma.user.findMany({
      where: { id: { notIn: [me, ...blocked.map((r) => r.userId === me ? r.targetId : r.userId)] }, OR: [
        { memberships: { some: { server: { members: { some: { userId: me } } } } } },
        { relatedBy: { some: { userId: me, type: 'FRIEND' } } },
      ] },
      select: userPublicSelect,
      orderBy: { username: 'asc' },
      take: 200,
    });
  }

  private async getGroup(channelId: string, me: string): Promise<DmRow> {
    const ch = await this.prisma.channel.findFirst({
      where: { id: channelId, participants: { some: { userId: me } } },
      include: dmInclude,
    });
    if (!ch) throw new NotFoundException('Conversación no encontrada');
    if (ch.type !== 'GROUP_DM') throw new BadRequestException('Solo se pueden añadir personas a grupos');
    return ch;
  }

  private async assertShareServer(me: string, ids: string[]): Promise<void> {
    const blocked = await this.prisma.relationship.count({ where: { type: 'BLOCKED', OR: [{ userId: me, targetId: { in: ids } }, { targetId: me, userId: { in: ids } }] } });
    if (blocked) throw new ForbiddenException('No puedes abrir una conversación con estas personas');
    const shared = await this.prisma.member.findMany({
      where: { userId: { in: ids }, server: { members: { some: { userId: me } } } },
      distinct: ['userId'],
      select: { userId: true },
    });
    const friends = await this.prisma.relationship.findMany({ where: { userId: me, targetId: { in: ids }, type: 'FRIEND' }, select: { targetId: true } });
    const allowed = new Set([...shared.map((m) => m.userId), ...friends.map((r) => r.targetId)]);
    if (allowed.size !== ids.length) {
      throw new ForbiddenException('Solo puedes escribir a personas con las que compartes un servidor');
    }
  }

  async rename(me: string, channelId: string, name: string) {
    const ch = await this.getGroup(channelId, me);
    await this.prisma.channel.update({ where: { id: channelId }, data: { name } });
    this.realtime.emit(ch.participants.map((p) => room.user(p.userId)), 'DM_CHANNELS_UPDATE', { channelId });
  }
}
