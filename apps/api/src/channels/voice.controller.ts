import { Controller, ForbiddenException, Get, Header, NotFoundException, Param, Post, ServiceUnavailableException } from '@nestjs/common';
import { hasPermission, IdParam, Permission, type VoiceOccupant } from '@ezydc/shared';
import { AccessToken, TrackSource } from 'livekit-server-sdk';
import { CurrentUser } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { PermissionsService } from '../core/permissions.service';
import { PrismaService } from '../core/prisma.service';
import { VoiceService } from './voice.service';

@Controller('voice')
export class VoiceController {
  constructor(
    private readonly permissions: PermissionsService,
    private readonly prisma: PrismaService,
    private readonly voice: VoiceService,
  ) {}

  @Get('servers/:serverId/occupants')
  @Header('Cache-Control', 'no-store')
  async occupants(@Param('serverId', new ZodPipe(IdParam)) serverId: string, @CurrentUser() userId: string): Promise<Record<string, VoiceOccupant[]>> {
    await this.permissions.assertServer(serverId, userId);
    const channels = await this.prisma.channel.findMany({ where: { serverId, type: 'VOICE' }, select: { id: true } });
    const visible = await Promise.all(
      channels.map(async ({ id }) => hasPermission((await this.permissions.channelPermissions(id, userId)).perms, Permission.VIEW_CHANNEL)),
    );
    return this.voice.occupants(channels.filter((_, i) => visible[i]).map((c) => c.id));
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
    if (canStream) sources.push(TrackSource.CAMERA, TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO);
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
