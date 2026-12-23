import { Inject, Injectable, Logger, type OnModuleInit, type OnModuleDestroy } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/config';
import { CacheService } from '../core/cache.service';
import { PrismaService } from '../core/prisma.service';
import { StorageService } from './storage.service';

@Injectable()
export class CleanupService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(CleanupService.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;
  constructor(private readonly storage: StorageService, private readonly prisma: PrismaService, private readonly cache: CacheService, @Inject(APP_CONFIG) private readonly cfg: AppConfig) {}
  onModuleInit() {
    if (!this.cfg.R2_CLEANUP_ENABLED || !this.storage.enabled) return;
    this.timer = setInterval(() => void this.run().catch((e) => this.log.warn(e)), 6 * 3600_000);
    this.timer.unref();
  }
  onModuleDestroy() { clearInterval(this.timer); }
  async run(dryRun = false): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      // Un trabajo por hora entre réplicas; se conserva el lock hasta caducar.
      if (this.cache.redis && !(await this.cache.redis.set('storage:cleanup:lock', '1', 'EX', 3600, 'NX'))) return 0;
      let removed = 0;
      const cutoff = Date.now() - 24 * 3600_000;
      for (const prefix of ['att/', 'emojis/', 'profiles/']) {
        let cursor: string | undefined;
        do {
          const page = await this.storage.list(prefix, cursor);
          const candidates = page.objects.filter((o) => o.modified.getTime() < cutoff);
          const urls = candidates.map((o) => this.storage.publicUrl(o.key));
          const [attachments, emojis, profiles] = await Promise.all([
            this.prisma.attachment.findMany({ where: { url: { in: urls } }, select: { url: true } }),
            this.prisma.emoji.findMany({ where: { imageUrl: { in: urls } }, select: { imageUrl: true } }),
            prefix === 'profiles/' && urls.length > 0 ? this.prisma.user.findMany({ where: { OR: [{ avatarUrl: { in: urls } }, { bannerUrl: { in: urls } }] }, select: { avatarUrl: true, bannerUrl: true } }) : [],
          ]);
          const used = new Set([...attachments.map((a) => a.url), ...emojis.map((e) => e.imageUrl), ...profiles.flatMap((p) => [p.avatarUrl, p.bannerUrl])]);
          const keys = candidates.filter((o) => !used.has(this.storage.publicUrl(o.key))).map((o) => o.key);
          if (!dryRun) await this.storage.deleteAndWait(keys);
          removed += keys.length;
          cursor = page.next;
        } while (cursor);
      }
      this.log.log(`${dryRun ? 'Objetos huérfanos detectados' : 'Objetos huérfanos borrados'}: ${removed}`);
      return removed;
    } finally { this.running = false; }
  }
}
