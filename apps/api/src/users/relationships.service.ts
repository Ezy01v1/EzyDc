import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { RelationshipDto } from '@ezydc/shared';
import { PresenceService } from '../core/presence.service';
import { PrismaService } from '../core/prisma.service';
import { RealtimeService, room } from '../core/realtime.service';
import { userPublicSelect } from '../common/mappers';

@Injectable()
export class RelationshipsService {
  constructor(private readonly prisma: PrismaService, private readonly presence: PresenceService, private readonly realtime: RealtimeService) {}
  async list(userId: string): Promise<RelationshipDto[]> {
    const rows = await this.prisma.relationship.findMany({ where: { userId }, select: { type: true, target: { select: { ...userPublicSelect, status: true } } }, orderBy: { createdAt: 'desc' }, take: 1000 });
    const conns = await this.presence.counts(rows.map((r) => r.target.id));
    return rows.map(({ type, target: { status, ...target } }, i) => ({
      type,
      target,
      // La presencia solo se comparte entre amistades.
      ...(type === 'FRIEND' ? { presence: (conns[i] ?? 0) > 0 && status !== 'INVISIBLE' ? status : 'OFFLINE' as const } : {}),
    }));
  }
  async request(userId: string, username: string) {
    const target = await this.prisma.user.findUnique({ where: { username }, select: { id: true } });
    if (!target) throw new NotFoundException('Usuario no encontrado');
    await this.change(userId, target.id, 'request');
  }
  async change(userId: string, targetId: string, action: 'request' | 'accept' | 'block' | 'remove') {
    if (userId === targetId) throw new BadRequestException('Elige a otra persona');
    // Qué ve ahora la otra persona; undefined = para ella no cambió nada (un bloqueo no se delata).
    const seen = await this.prisma.$transaction(async (tx): Promise<'PENDING_INCOMING' | 'FRIEND' | null | undefined> => {
      // Mismo orden de bloqueo para solicitudes simultáneas en direcciones opuestas.
      const users = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM users WHERE id IN (${userId}::uuid, ${targetId}::uuid) ORDER BY id FOR UPDATE`;
      if (users.length !== 2) throw new NotFoundException('Usuario no encontrado');
      const ownKey = { userId_targetId: { userId, targetId } };
      const otherKey = { userId_targetId: { userId: targetId, targetId: userId } };
      const [own, other] = await Promise.all([tx.relationship.findUnique({ where: ownKey }), tx.relationship.findUnique({ where: otherKey })]);
      if (action === 'remove' || action === 'block') {
        await tx.relationship.deleteMany({ where: { userId, targetId } });
        await tx.relationship.deleteMany({ where: { userId: targetId, targetId: userId, type: { not: 'BLOCKED' } } });
        if (action === 'block') await tx.relationship.create({ data: { userId, targetId, type: 'BLOCKED' } });
        return other && other.type !== 'BLOCKED' ? null : undefined;
      }
      if (own?.type === 'BLOCKED' || other?.type === 'BLOCKED') throw new ForbiddenException('No se puede enviar la solicitud');
      if (own?.type === 'FRIEND') return undefined;
      if (action === 'accept' && own?.type !== 'PENDING_INCOMING') throw new BadRequestException('No hay una solicitud pendiente');
      const accept = action === 'accept' || own?.type === 'PENDING_INCOMING';
      const type = accept ? 'FRIEND' : 'PENDING_OUTGOING';
      const reverse = accept ? 'FRIEND' : 'PENDING_INCOMING';
      await tx.relationship.upsert({ where: ownKey, create: { userId, targetId, type }, update: { type } });
      await tx.relationship.upsert({ where: otherKey, create: { userId: targetId, targetId: userId, type: reverse }, update: { type: reverse } });
      return other?.type === reverse ? undefined : reverse;
    });
    if (seen === undefined) return;
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: userPublicSelect });
    this.realtime.emit(room.user(targetId), 'RELATIONSHIP_UPDATE', { user, type: seen });
  }
}
