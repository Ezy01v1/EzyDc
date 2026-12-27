import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { type AuditLogDto, type BanDto, hasPermission, Permission, type TimeoutInput, type UpdateServerInput, type WordFilterDto } from '@ezydc/shared';
import { VoiceService } from '../channels/voice.service';
import { userPublicSelect } from '../common/mappers';
import { CacheService } from '../core/cache.service';
import { PermissionsService } from '../core/permissions.service';
import { PrismaService } from '../core/prisma.service';
import { RealtimeService, room } from '../core/realtime.service';
import { wordsKey } from './message-rules.service';

const MAX_WORDS = 200;

/** Nadie modera a quien tiene un rol igual o superior al suyo, ni al dueño, ni a sí mismo. */
@Injectable()
export class ModerationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionsService,
    private readonly realtime: RealtimeService,
    private readonly cache: CacheService,
    private readonly voice: VoiceService,
  ) {}

  async kick(serverId: string, actorId: string, userId: string, reason?: string): Promise<void> {
    if (!(await this.assertTarget(serverId, actorId, userId, Permission.KICK_MEMBERS))) throw new NotFoundException('Esa persona no está en la comunidad');
    await this.prisma.$transaction([
      this.prisma.member.deleteMany({ where: { serverId, userId } }),
      this.log(serverId, actorId, 'MEMBER_KICK', userId, null, reason),
    ]);
    await this.expel(serverId, userId);
  }

  async ban(serverId: string, actorId: string, userId: string, reason?: string): Promise<void> {
    const isMember = await this.assertTarget(serverId, actorId, userId, Permission.BAN_MEMBERS);
    if (!isMember && !(await this.prisma.user.count({ where: { id: userId } }))) throw new NotFoundException('Esa persona no existe');
    await this.prisma.$transaction([
      this.prisma.ban.upsert({ where: { serverId_userId: { serverId, userId } }, create: { serverId, userId, moderatorId: actorId, reason }, update: { moderatorId: actorId, reason } }),
      this.prisma.member.deleteMany({ where: { serverId, userId } }),
      this.log(serverId, actorId, 'MEMBER_BAN', userId, null, reason),
    ]);
    if (isMember) await this.expel(serverId, userId);
  }

  async unban(serverId: string, actorId: string, userId: string): Promise<void> {
    await this.perms.assertServer(serverId, actorId, Permission.BAN_MEMBERS);
    const { count } = await this.prisma.ban.deleteMany({ where: { serverId, userId } });
    if (!count) throw new NotFoundException('Esa persona no está baneada');
    await this.log(serverId, actorId, 'MEMBER_UNBAN', userId);
  }

  async bans(serverId: string, actorId: string): Promise<BanDto[]> {
    await this.perms.assertServer(serverId, actorId, Permission.BAN_MEMBERS);
    const rows = await this.prisma.ban.findMany({ where: { serverId }, orderBy: { createdAt: 'desc' }, take: 200, include: { user: { select: userPublicSelect } } });
    return rows.map((b) => ({ user: b.user, reason: b.reason, createdAt: b.createdAt.toISOString() }));
  }

  async timeout(serverId: string, actorId: string, userId: string, input: TimeoutInput): Promise<void> {
    if (!(await this.assertTarget(serverId, actorId, userId, Permission.MODERATE_MEMBERS))) throw new NotFoundException('Esa persona no está en la comunidad');
    const target = await this.perms.getBase(serverId, userId);
    if (input.seconds && target && hasPermission(target.perms, Permission.ADMINISTRATOR)) throw new ForbiddenException('No se puede aislar a quien administra la comunidad');
    const until = input.seconds ? new Date(Date.now() + input.seconds * 1000) : null;
    await this.prisma.$transaction([
      this.prisma.member.update({ where: { serverId_userId: { serverId, userId } }, data: { timeoutUntil: until } }),
      this.log(serverId, actorId, until ? 'MEMBER_TIMEOUT' : 'MEMBER_TIMEOUT_END', userId, until?.toISOString() ?? null, input.reason),
    ]);
    await this.perms.invalidateMember(serverId, userId);
    // El token de voz ya emitido conserva sus permisos: se le saca de la sala.
    if (until) await this.voice.disconnect(serverId, userId);
    this.realtime.emit(room.server(serverId), 'ROLES_UPDATE', { serverId });
  }

  async words(serverId: string, actorId: string): Promise<WordFilterDto[]> {
    await this.perms.assertServer(serverId, actorId, Permission.MANAGE_SERVER);
    return this.prisma.wordFilter.findMany({ where: { serverId }, orderBy: { pattern: 'asc' }, select: { id: true, pattern: true } });
  }

  async addWord(serverId: string, actorId: string, pattern: string): Promise<WordFilterDto> {
    const current = await this.words(serverId, actorId);
    const same = current.find((w) => w.pattern.toLowerCase() === pattern.toLowerCase());
    if (same) return same;
    if (current.length >= MAX_WORDS) throw new BadRequestException(`Máximo ${MAX_WORDS} palabras`);
    const word = await this.prisma.wordFilter.create({ data: { serverId, pattern }, select: { id: true, pattern: true } });
    await this.cache.del(wordsKey(serverId));
    await this.log(serverId, actorId, 'WORD_ADD', null, pattern);
    return word;
  }

  async removeWord(serverId: string, actorId: string, id: string): Promise<void> {
    await this.perms.assertServer(serverId, actorId, Permission.MANAGE_SERVER);
    const word = await this.prisma.wordFilter.findFirst({ where: { id, serverId } });
    if (!word) throw new NotFoundException('Esa palabra ya no está en la lista');
    await this.prisma.wordFilter.delete({ where: { id } });
    await this.cache.del(wordsKey(serverId));
    await this.log(serverId, actorId, 'WORD_REMOVE', null, word.pattern);
  }

  async updateServer(serverId: string, actorId: string, input: UpdateServerInput): Promise<void> {
    await this.perms.assertServer(serverId, actorId, Permission.MANAGE_SERVER);
    await this.prisma.$transaction([
      this.prisma.server.update({ where: { id: serverId }, data: { name: input.name, ...(input.description === undefined ? {} : { description: input.description || null }) } }),
      this.log(serverId, actorId, 'SERVER_UPDATE', null, input.name ?? null),
    ]);
    this.realtime.emit(room.server(serverId), 'ROLES_UPDATE', { serverId });
  }

  async auditLog(serverId: string, actorId: string): Promise<AuditLogDto[]> {
    await this.perms.assertServer(serverId, actorId, Permission.VIEW_AUDIT_LOG);
    const rows = await this.prisma.auditLog.findMany({ where: { serverId }, orderBy: { id: 'desc' }, take: 100 });
    const ids = [...new Set(rows.flatMap((r) => [r.actorId, r.targetId]).filter((x): x is string => !!x))];
    const users = new Map((await this.prisma.user.findMany({ where: { id: { in: ids } }, select: userPublicSelect })).map((u) => [u.id, u]));
    return rows.map((r) => ({
      id: r.id, action: r.action, reason: r.reason, createdAt: r.createdAt.toISOString(),
      actor: users.get(r.actorId ?? '') ?? null, target: users.get(r.targetId ?? '') ?? null,
      detail: typeof r.changes === 'string' ? r.changes : null,
    }));
  }

  /** true si es miembro. */
  private async assertTarget(serverId: string, actorId: string, userId: string, flag: bigint): Promise<boolean> {
    const actor = await this.perms.assertServer(serverId, actorId, flag);
    if (actorId === userId) throw new BadRequestException('No puedes hacerlo contigo');
    const target = await this.perms.getBase(serverId, userId);
    if (target && (target.isOwner || target.top >= actor.top)) throw new ForbiddenException('Tiene un rol igual o superior al tuyo');
    return !!target;
  }

  private log(serverId: string, actorId: string, action: string, targetId: string | null = null, detail: string | null = null, reason?: string) {
    return this.prisma.auditLog.create({ data: { serverId, actorId, action, targetId, reason, ...(detail ? { changes: detail } : {}) } });
  }

  private async expel(serverId: string, userId: string): Promise<void> {
    await this.perms.invalidateMember(serverId, userId);
    const channels = await this.prisma.channel.findMany({ where: { serverId }, select: { id: true } });
    this.realtime.leaveRooms(userId, [room.server(serverId), ...channels.map((c) => room.channel(c.id))]);
    this.realtime.emit(room.server(serverId), 'MEMBER_REMOVE', { serverId, userId });
    // Para esa persona, la comunidad desaparece de la lista.
    this.realtime.emit(room.user(userId), 'SERVER_DELETE', { id: serverId });
    await this.voice.disconnect(serverId, userId);
  }
}
