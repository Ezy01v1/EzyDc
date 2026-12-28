import { z } from 'zod';

export type MusicSource = 'youtube' | 'spotify';
export interface MusicItem {
  id: string;
  source: MusicSource;
  /** YouTube: id del vídeo. Spotify: "track/ID", "album/ID"… */
  ref: string;
  title: string;
  addedBy: string;
}
/** `positionMs` es la posición en el momento de enviarlo. */
export interface MusicState {
  channelId: string;
  current: MusicItem | null;
  queue: MusicItem[];
  playing: boolean;
  positionMs: number;
}

const YOUTUBE_ID = /^[\w-]{11}$/;

/** Reconoce enlaces de YouTube y Spotify. null = no es un enlace admitido. */
export function parseMusicLink(text: string): { source: MusicSource; ref: string } | null {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  const path = url.pathname.split('/').filter(Boolean);
  if (host === 'youtu.be' || host === 'youtube.com') {
    const id = host === 'youtu.be' ? path[0] : path[0] === 'watch' ? url.searchParams.get('v') : ['shorts', 'live', 'embed'].includes(path[0] ?? '') ? path[1] : null;
    return id && YOUTUBE_ID.test(id) ? { source: 'youtube', ref: id } : null;
  }
  if (host === 'open.spotify.com') {
    const [type, id] = path[0]?.startsWith('intl-') ? path.slice(1) : path;
    return type && id && ['track', 'album', 'playlist', 'episode', 'show', 'artist'].includes(type) && /^[A-Za-z0-9]{22}$/.test(id) ? { source: 'spotify', ref: `${type}/${id}` } : null;
  }
  return null;
}

export const MusicActionInput = z.discriminatedUnion('action', [
  z.object({ action: z.literal('add'), url: z.string().trim().max(2048) }),
  z.object({ action: z.literal('play'), itemId: z.string().uuid().optional() }),
  z.object({ action: z.literal('pause'), itemId: z.string().uuid().optional() }),
  z.object({ action: z.literal('seek'), itemId: z.string().uuid().optional(), positionMs: z.number().int().min(0).max(86_400_000) }),
  // Con el id de lo que sonaba: si varias personas avisan a la vez del final, solo salta una.
  z.object({ action: z.literal('next'), itemId: z.string().uuid() }),
  z.object({ action: z.literal('move'), itemId: z.string().uuid(), direction: z.enum(['up', 'down']) }),
  z.object({ action: z.literal('remove'), itemId: z.string().uuid() }),
  z.object({ action: z.literal('stop') }),
]);
export type MusicActionInput = z.infer<typeof MusicActionInput>;
