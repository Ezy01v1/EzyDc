import { BadRequestException, HttpException, Injectable } from '@nestjs/common';
import { hasPermission, Permission } from '@ezydc/shared';
import { CacheService } from '../core/cache.service';
import type { ChannelMeta } from '../core/permissions.service';
import { PrismaService } from '../core/prisma.service';
import { findBlockedWord } from './word-filter';

export const wordsKey = (serverId: string) => `words:${serverId}`;

/** Filtro de palabras y modo lento. Quien modera mensajes o canales está exento. */
@Injectable()
export class MessageRulesService {
  constructor(private readonly prisma: PrismaService, private readonly cache: CacheService) {}

  private exempt = (perms: bigint) => hasPermission(perms, Permission.MANAGE_MESSAGES) || hasPermission(perms, Permission.MANAGE_CHANNELS);

  async checkWords(serverId: string | null, perms: bigint, content: string): Promise<void> {
    if (!serverId || !content || this.exempt(perms)) return;
    let words = await this.cache.get<string[]>(wordsKey(serverId));
    if (!words) {
      words = (await this.prisma.wordFilter.findMany({ where: { serverId }, select: { pattern: true } })).map((w) => w.pattern);
      await this.cache.set(wordsKey(serverId), words, 300);
    }
    if (findBlockedWord(content, words)) throw new BadRequestException('Tu mensaje contiene una palabra que esta comunidad no permite');
  }

  async checkSlowmode(meta: ChannelMeta, userId: string, perms: bigint): Promise<void> {
    const seconds = meta.slowmodeSeconds ?? 0;
    if (!seconds || !meta.serverId || this.exempt(perms)) return;
    const key = `slow:${meta.id}:${userId}`;
    const until = await this.cache.get<number>(key);
    const wait = until ? Math.ceil((until - Date.now()) / 1000) : 0;
    if (wait > 0) throw new HttpException(`Modo lento: espera ${wait} s para volver a escribir`, 429);
    await this.cache.set(key, Date.now() + seconds * 1000, seconds);
  }
}
