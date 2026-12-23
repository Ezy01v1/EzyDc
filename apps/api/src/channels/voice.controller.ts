import { Controller, ForbiddenException, Header, NotFoundException, Param, Post, ServiceUnavailableException } from '@nestjs/common';
import { IdParam, hasPermission, Permission } from '@ezydc/shared';
import { AccessToken, TrackSource } from 'livekit-server-sdk';
import { CurrentUser } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { PermissionsService } from '../core/permissions.service';

@Controller('voice')
export class VoiceController {
  constructor(private readonly permissions: PermissionsService) {}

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
