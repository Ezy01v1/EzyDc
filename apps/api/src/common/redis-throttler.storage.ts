import { Injectable } from '@nestjs/common';
import { ThrottlerStorageService, type ThrottlerStorage } from '@nestjs/throttler';
import { CacheService } from '../core/cache.service';

/** Ventana fija y bloqueo atómicos, compartidos por todas las réplicas. */
@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage {
  private readonly fallback = new ThrottlerStorageService();
  constructor(private readonly cache: CacheService) {}

  async increment(key: string, ttl: number, limit: number, blockDuration: number, name: string) {
    if (!this.cache.redis) return this.fallback.increment(key, ttl, limit, blockDuration, name);
    const result = await this.cache.redis.eval(`
      local blocked = redis.call('PTTL', KEYS[2])
      local hits = tonumber(redis.call('GET', KEYS[1]) or '0')
      if blocked > 0 then return {hits, math.max(0, redis.call('PTTL', KEYS[1])), 1, blocked} end
      hits = redis.call('INCR', KEYS[1])
      if hits == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
      local remaining = redis.call('PTTL', KEYS[1])
      if hits > tonumber(ARGV[2]) then
        local duration = tonumber(ARGV[3])
        if duration <= 0 then duration = remaining end
        redis.call('PEXPIRE', KEYS[1], math.max(1, duration))
        redis.call('SET', KEYS[2], '1', 'PX', math.max(1, duration))
        return {hits, remaining, 1, duration}
      end
      return {hits, remaining, 0, 0}
    `, 2, `rate:{${key}}:${name}:hits`, `rate:{${key}}:${name}:block`, ttl, limit, blockDuration) as number[];
    return { totalHits: result[0], timeToExpire: Math.ceil(result[1] / 1000), isBlocked: result[2] === 1, timeToBlockExpire: Math.ceil(result[3] / 1000) };
  }

  onApplicationShutdown() { this.fallback.onApplicationShutdown(); }
}
