import { Controller, Get, NotFoundException, Param, ParseIntPipe, Res } from '@nestjs/common';
import { IdParam, Permission, type EmbedDto } from '@ezydc/shared';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { PermissionsService } from '../core/permissions.service';
import { PrismaService } from '../core/prisma.service';
import { safeFetch } from './safe-fetch';
@Controller('previews/images')
export class PreviewImagesController {
  constructor(private readonly prisma: PrismaService, private readonly perms: PermissionsService) {}
  @Get(':messageId/:index')
  async image(@CurrentUser() me: string, @Param('messageId', new ZodPipe(IdParam)) messageId: string, @Param('index', ParseIntPipe) index: number, @Res() res: Response) {
    if (index < 0 || index > 2) throw new NotFoundException();
    const message = await this.prisma.message.findUnique({ where: { id: messageId }, select: { channelId: true, embeds: true } });
    if (!message) throw new NotFoundException();
    await this.perms.assertChannel(message.channelId, me, Permission.READ_MESSAGE_HISTORY);
    const image = (message.embeds as unknown as EmbedDto[])[index]?.image;
    if (!image) throw new NotFoundException();
    const result = await safeFetch(image, { maxBytes: 2 * 1024 * 1024, accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif' });
    const type = result.contentType.split(';')[0].trim().toLowerCase();
    if (result.status !== 200 || !['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif'].includes(type)) throw new NotFoundException();
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(result.body);
  }
}
