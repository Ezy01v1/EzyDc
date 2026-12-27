import { Injectable } from '@nestjs/common';
import type { VoiceOccupant } from '@ezydc/shared';
import { RoomServiceClient, TrackSource } from 'livekit-server-sdk';
import { userPublicSelect } from '../common/mappers';
import { PrismaService } from '../core/prisma.service';

@Injectable()
export class VoiceService {
  constructor(private readonly prisma: PrismaService) {}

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
