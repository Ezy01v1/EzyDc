import { randomUUID } from 'node:crypto';
import { BadRequestException, Injectable } from '@nestjs/common';
import { type MusicActionInput, type MusicItem, type MusicState, parseMusicLink } from '@ezydc/shared';
import { CacheService } from '../core/cache.service';
import { type ChannelMeta, PermissionsService } from '../core/permissions.service';

interface Stored { current: MusicItem | null; queue: MusicItem[]; playing: boolean; positionMs: number; at: number }
const TTL = 6 * 3600;
const MAX_QUEUE = 50;
const empty = (): Stored => ({ current: null, queue: [], playing: false, positionMs: 0, at: Date.now() });

/** Música compartida de una sala. El servidor lleva el reloj; cada persona reproduce en su dispositivo. */
@Injectable()
export class MusicService {
  /** Una acción a la vez por sala: dos personas añadiendo no se pisan. */
  private readonly locks = new Map<string, Promise<unknown>>();

  constructor(private readonly cache: CacheService, private readonly perms: PermissionsService) {}

  private key = (channelId: string) => `music:${channelId}`;
  private position = (s: Stored) => (s.playing ? s.positionMs + (Date.now() - s.at) : s.positionMs);

  private toDto(channelId: string, s: Stored): MusicState {
    return { channelId, current: s.current, queue: s.queue, playing: s.playing, positionMs: this.position(s) };
  }

  async get(channelId: string): Promise<MusicState> {
    return this.toDto(channelId, (await this.cache.get<Stored>(this.key(channelId))) ?? empty());
  }

  async act(meta: ChannelMeta, userId: string, input: MusicActionInput): Promise<MusicState> {
    // El título se pide fuera del turno para no bloquear al resto.
    const item = input.action === 'add' ? await this.resolve(input.url, userId) : null;
    const run = (this.locks.get(meta.id) ?? Promise.resolve()).catch(() => {}).then(async () => {
      const s = (await this.cache.get<Stored>(this.key(meta.id))) ?? empty();
      if (!this.apply(s, input, item)) return this.toDto(meta.id, s);
      if (s.current) await this.cache.set(this.key(meta.id), s, TTL);
      else await this.cache.del(this.key(meta.id));
      const dto = this.toDto(meta.id, s);
      await this.perms.emitToChannelViewers(meta, 'MUSIC_UPDATE', dto);
      return dto;
    });
    this.locks.set(meta.id, run);
    try {
      return await run;
    } finally {
      if (this.locks.get(meta.id) === run) this.locks.delete(meta.id);
    }
  }

  /** Modifica el estado; false = no cambió nada. */
  private apply(s: Stored, input: MusicActionInput, item: MusicItem | null): boolean {
    const start = (next: MusicItem | null) => Object.assign(s, { current: next, playing: !!next, positionMs: 0, at: Date.now() });
    switch (input.action) {
      case 'add':
        if (!s.current) start(item);
        else {
          if (s.queue.length >= MAX_QUEUE) throw new BadRequestException(`La cola admite ${MAX_QUEUE} canciones`);
          s.queue.push(item!);
        }
        return true;
      case 'play':
      case 'pause': {
        const playing = input.action === 'play';
        if (!s.current || (input.itemId && s.current.id !== input.itemId) || s.playing === playing) return false;
        Object.assign(s, { positionMs: this.position(s), playing, at: Date.now() });
        return true;
      }
      case 'seek':
        if (!s.current || (input.itemId && s.current.id !== input.itemId)) return false;
        Object.assign(s, { positionMs: input.positionMs, at: Date.now() });
        return true;
      case 'next':
        if (s.current?.id !== input.itemId) return false;
        start(s.queue.shift() ?? null);
        return true;
      case 'move': {
        const index = s.queue.findIndex((song) => song.id === input.itemId);
        const target = index + (input.direction === 'up' ? -1 : 1);
        if (index < 0 || target < 0 || target >= s.queue.length) return false;
        [s.queue[index], s.queue[target]] = [s.queue[target]!, s.queue[index]!];
        return true;
      }
      case 'remove': {
        const before = s.queue.length;
        s.queue = s.queue.filter((x) => x.id !== input.itemId);
        return s.queue.length !== before;
      }
      case 'stop':
        if (!s.current) return false;
        Object.assign(s, empty());
        return true;
    }
  }

  private async resolve(url: string, userId: string): Promise<MusicItem> {
    const link = parseMusicLink(url);
    if (!link) throw new BadRequestException('Pega un enlace de YouTube o de Spotify');
    // Dirección reconstruida desde el id ya validado: nunca se visita lo que escribió la persona.
    const target = link.source === 'youtube' ? `https://www.youtube.com/watch?v=${link.ref}` : `https://open.spotify.com/${link.ref}`;
    const oembed = link.source === 'youtube' ? 'https://www.youtube.com/oembed?format=json&url=' : 'https://open.spotify.com/oembed?url=';
    let title = link.source === 'youtube' ? 'Vídeo de YouTube' : 'Spotify';
    const res = await fetch(oembed + encodeURIComponent(target), { signal: AbortSignal.timeout(4000) }).catch(() => null);
    if (res && [400, 401, 403, 404].includes(res.status)) throw new BadRequestException('Ese enlace no existe o no permite reproducirse fuera de su página');
    if (res?.ok) {
      const data = (await res.json().catch(() => null)) as { title?: unknown } | null;
      if (typeof data?.title === 'string' && data.title.trim()) title = data.title.trim().slice(0, 200);
    }
    return { id: randomUUID(), ...link, title, addedBy: userId };
  }
}
