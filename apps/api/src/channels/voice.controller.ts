import { Controller, ForbiddenException, Get, Header, NotFoundException, Param, Post, ServiceUnavailableException } from '@nestjs/common';
import { IdParam, hasPermission, Permission, type VoiceOccupant } from '@ezydc/shared';
import { AccessToken, RoomServiceClient, TrackSource } from 'livekit-server-sdk';
import { CurrentUser } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { PermissionsService } from '../core/permissions.service';
import { PrismaService } from '../core/prisma.service';
import { userPublicSelect } from '../common/mappers';

@Controller('voice')
export class VoiceController {
  constructor(private readonly permissions: PermissionsService, private readonly prisma: PrismaService) {}

  @Get('servers/:serverId/occupants')
  @Header('Cache-Control', 'no-store')
  async occupants(@Param('serverId', new ZodPipe(IdParam)) serverId: string, @CurrentUser() userId: string): Promise<Record<string, VoiceOccupant[]>> {
    await this.permissions.assertServer(serverId, userId);
    const { LIVEKIT_URL: url, LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret } = process.env;
    if (!url || !key || !secret) return {};

    const channels = await this.prisma.channel.findMany({ where: { serverId, type: 'VOICE' }, select: { id: true } });
    const allowed = new Map<string, string>();
    await Promise.all(channels.map(async ({ id }) => {
      const { perms } = await this.permissions.channelPermissions(id, userId);
      if (hasPermission(perms, Permission.VIEW_CHANNEL)) allowed.set('voice-' + id, id);
    }));
    if (!allowed.size) return {};

    const host = new URL(url);
    host.protocol = host.protocol === 'wss:' ? 'https:' : 'http:';
    const livekit = new RoomServiceClient(host.origin, key, secret);
    const rooms = await livekit.listRooms([...allowed.keys()]);
    const presence = await Promise.all(rooms.filter((room) => allowed.has(room.name)).map(async (room) => {
      try {
        return { channelId: allowed.get(room.name)!, participants: await livekit.listParticipants(room.name) };
      } catch (error) {
        // La sala puede cerrar entre las dos consultas.
        if ((error as { status?: number }).status === 404) return { channelId: allowed.get(room.name)!, participants: [] };
        throw error;
      }
    }));
    const ids = [...new Set(presence.flatMap(({ participants }) => participants.map((person) => person.identity)))];
    if (!ids.length) return {};
    const users = await this.prisma.user.findMany({ where: { id: { in: ids }, memberships: { some: { serverId } } }, select: userPublicSelect });
    const byId = new Map(users.map((user) => [user.id, user]));
    return Object.fromEntries(presence.map(({ channelId, participants }) => [channelId, participants.flatMap((person) => {
      const user = byId.get(person.identity);
      return user ? [{
        user,
        micMuted: !person.tracks.some((track) => track.source === TrackSource.MICROPHONE && !track.muted),
        sharingScreen: person.tracks.some((track) => track.source === TrackSource.SCREEN_SHARE && !track.muted),
      }] : [];
    })]));
  }

  @Post(':channelId/token')
  @Header('Cache-Control', 'no-store')
  async token(@Param('channelId', new ZodPipe(IdParam)) channelId: string, @CurrentUser() userId: string) {
    const { meta, perms } = await this.permissions.channelPermissions(channelId, userId);
    if (!hasPermission(perms, Permission.VIEW_CHANNEL) || meta.type !== 'VOICE') {
      throw new NotFoundException('Canal de voz no encontrado');
    }
    if (!hasPermission(perms, Permission.CONNECT)) throw new ForbiddenException('No tienes permiso para entrar');
    const { LIVEKIT_URL: url, LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret } = process.env;
    if (!url || !key || !secret) throw new ServiceUnavailableException('El servicio de voz todavía no está configurado');
    const canSpeak = hasPermission(perms, Permission.SPEAK);
    const canStream = hasPermission(perms, Permission.STREAM);
    const sources: TrackSource[] = [];
    if (canSpeak) sources.push(TrackSource.MICROPHONE);
    if (canStream) sources.push(TrackSource.CAMERA, TrackSource.SCREEN_SHARE);
    const token = new AccessToken(key, secret, { identity: userId, ttl: 120 });
    token.addGrant({
      roomJoin: true,
      room: 'voice-' + channelId,
      canSubscribe: true,
      canPublish: sources.length > 0,
      canPublishSources: sources,
      canPublishData: false,
    });
    return { url, token: await token.toJwt(), canSpeak, canStream };
  }
}
