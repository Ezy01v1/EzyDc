import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { UserPublic, VoiceOccupant } from '@ezydc/shared';
import { RoomServiceClient, TrackSource } from 'livekit-server-sdk';
import { userPublicSelect } from '../common/mappers';
import { PrismaService } from '../core/prisma.service';

@Injectable()
export class VoiceService {
  constructor(private readonly prisma: PrismaService) {}

  get configured(): boolean {
    const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = process.env;
    return !!(LIVEKIT_URL && LIVEKIT_API_KEY && LIVEKIT_API_SECRET);
  }

  /** Las dos personas de un mensaje directo. Falla si no participas o si hay un bloqueo entre ambas. */
  async directPeer(channelId: string, userId: string): Promise<{ self: UserPublic; peer: UserPublic }> {
    const channel = await this.prisma.channel.findFirst({
      where: { id: channelId, type: 'DM', participants: { some: { userId } } },
      select: { participants: { select: { user: { select: userPublicSelect } } } },
    });
    const self = channel?.participants.find((p) => p.user.id === userId)?.user;
    const peer = channel?.participants.find((p) => p.user.id !== userId)?.user;
    if (!self || !peer) throw new NotFoundException('Conversación no encontrada');
    const blocked = await this.prisma.relationship.count({ where: { type: 'BLOCKED', OR: [{ userId, targetId: peer.id }, { userId: peer.id, targetId: userId }] } });
    if (blocked) throw new ForbiddenException('No puedes llamar a esta persona');
    return { self, peer };
  }

  /** Salas en las que está alguien ahora mismo. Si LiveKit no responde, se le da por libre. */
  async roomsOf(userId: string): Promise<string[]> {
    const channels = await this.prisma.channel.findMany({
      where: { OR: [{ type: 'VOICE', server: { members: { some: { userId } } } }, { type: 'DM', participants: { some: { userId } } }] },
      select: { id: true },
    });
    const inside = await this.occupants(channels.map((c) => c.id)).catch(() => ({}) as Record<string, VoiceOccupant[]>);
    return Object.keys(inside).filter((id) => inside[id]!.some((o) => o.user.id === userId));
  }

  /** Saca a alguien de las salas de una comunidad (expulsión o aislamiento). No falla si LiveKit no responde. */
  async disconnect(serverId: string, userId: string): Promise<void> {
    const { LIVEKIT_URL: url, LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret } = process.env;
    if (!url || !key || !secret) return;
    const channels = await this.prisma.channel.findMany({ where: { serverId, type: 'VOICE' }, select: { id: true } });
    const host = new URL(url);
    host.protocol = host.protocol === 'wss:' ? 'https:' : 'http:';
    const livekit = new RoomServiceClient(host.origin, key, secret);
    await Promise.allSettled(channels.map((c) => livekit.removeParticipant('voice-' + c.id, userId)));
  }

  /** Quién está en cada canal de voz. El llamante ya comprobó que esos canales son visibles. */
  async occupants(channelIds: string[]): Promise<Record<string, VoiceOccupant[]>> {
    const { LIVEKIT_URL: url, LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret } = process.env;
    if (!url || !key || !secret || !channelIds.length) return {};
    const allowed = new Map(channelIds.map((id) => ['voice-' + id, id]));

    const host = new URL(url);
    host.protocol = host.protocol === 'wss:' ? 'https:' : 'http:';
    const livekit = new RoomServiceClient(host.origin, key, secret);
    const rooms = await livekit.listRooms([...allowed.keys()]);
    const presence = await Promise.all(
      rooms
        .filter((room) => allowed.has(room.name))
        .map(async (room) => {
          const channelId = allowed.get(room.name)!;
          try {
            return { channelId, participants: await livekit.listParticipants(room.name) };
          } catch (error) {
            // La sala puede cerrar entre las dos consultas.
            if ((error as { status?: number }).status === 404) return { channelId, participants: [] };
            throw error;
          }
        }),
    );
    const ids = [...new Set(presence.flatMap(({ participants }) => participants.map((p) => p.identity)))];
    if (!ids.length) return {};
    const users = await this.prisma.user.findMany({ where: { id: { in: ids } }, select: userPublicSelect });
    const byId = new Map(users.map((user) => [user.id, user]));
    return Object.fromEntries(
      presence.map(({ channelId, participants }) => [
        channelId,
        participants.flatMap((person) => {
          const user = byId.get(person.identity);
          return user
            ? [{
                user,
                micMuted: !person.tracks.some((t) => t.source === TrackSource.MICROPHONE && !t.muted),
                sharingScreen: person.tracks.some((t) => t.source === TrackSource.SCREEN_SHARE && !t.muted),
              }]
            : [];
        }),
      ]),
    );
  }
}
