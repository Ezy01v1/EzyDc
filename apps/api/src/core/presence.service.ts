import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { CacheService } from './cache.service';
import { PrismaService } from './prisma.service';
import { RealtimeService, room } from './realtime.service';

const LEASE_MS = 90_000;
const INDEX = 'presence:leases:users';

/** Cada socket renueva su propia concesión; una instancia caída caduca en 90 s. */
@Injectable()
export class PresenceService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(PresenceService.name);
  private readonly local = new Map<string, Map<string, number>>();
  private timer?: ReturnType<typeof setInterval>;
  constructor(private readonly cache: CacheService, private readonly prisma: PrismaService, private readonly realtime: RealtimeService) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.sweep().catch((e) => this.log.warn(e)), 30_000);
    this.timer.unref();
  }
  onModuleDestroy() { clearInterval(this.timer); }

  async update(userId: string, socketId?: string, remove = false): Promise<number> {
    const now = Date.now();
    if (this.cache.redis) {
      return Number(await this.cache.redis.eval(`
        redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ARGV[1])
        if ARGV[2] ~= '' then
          if ARGV[3] == '1' then redis.call('ZREM', KEYS[1], ARGV[2])
          else redis.call('ZADD', KEYS[1], ARGV[4], ARGV[2]) end
        end
        local last = redis.call('ZREVRANGE', KEYS[1], 0, 0, 'WITHSCORES')
        if #last > 0 then
          redis.call('PEXPIRE', KEYS[1], ARGV[5])
          redis.call('ZADD', KEYS[2], last[2], ARGV[6])
        elseif ARGV[2] ~= '' then redis.call('ZREM', KEYS[2], ARGV[6]) end
        return redis.call('ZCARD', KEYS[1])
      `, 2, `presence:leases:${userId}`, INDEX, now, socketId ?? '', remove ? '1' : '0', now + LEASE_MS, LEASE_MS, userId));
    }
    const sockets = this.local.get(userId) ?? new Map<string, number>();
    for (const [id, expiry] of sockets) if (expiry <= now) sockets.delete(id);
    if (socketId) { if (remove) sockets.delete(socketId); else sockets.set(socketId, now + LEASE_MS); }
    if (sockets.size || !socketId) this.local.set(userId, sockets); else this.local.delete(userId);
    return sockets.size;
  }

  counts(userIds: string[]): Promise<number[]> { return Promise.all(userIds.map((id) => this.update(id))); }

  private async sweep() {
    const ids = this.cache.redis
      ? await this.cache.redis.zrangebyscore(INDEX, '-inf', Date.now())
      : [...this.local.keys()];
    for (const userId of ids) {
      if (await this.update(userId)) continue;
      if (this.cache.redis) await this.cache.redis.zrem(INDEX, userId); else this.local.delete(userId);
      const members = await this.prisma.member.findMany({ where: { userId }, select: { serverId: true } });
      this.realtime.emit(members.map((m) => room.server(m.serverId)), 'PRESENCE_UPDATE', { userId, status: 'OFFLINE' });
    }
  }
}
