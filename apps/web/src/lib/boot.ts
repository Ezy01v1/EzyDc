import type { UserSelf } from '@ezydc/shared';
import { api, ApiError } from './api';

export type BootPhase = 'loading' | 'waking' | 'offline';

/** Tiempo que se espera a un servidor dormido antes de darlo por caído. */
const WAKE_LIMIT_MS = 90_000;
const RETRY_MS = 3_000;
const SHOW_WAKING_MS = 3_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Options {
  /** Última cuenta usada aquí: permite abrir con lo guardado si no hay conexión. */
  cached: UserSelf | null;
  onPhase: (phase: BootPhase) => void;
  signal: AbortSignal;
  load?: () => Promise<UserSelf>;
  wait?: (ms: number) => Promise<unknown>;
  now?: () => number;
}

/**
 * Averigua quién ha entrado. `null` = nadie; `'offline'` = no se pudo saber.
 * Un 5xx no significa "sin sesión": el servidor puede estar despertando, así que se insiste.
 */
export async function bootSession({ cached, onPhase, signal, load = () => api<UserSelf>('/auth/me', { signal }), wait = sleep, now = Date.now }: Options): Promise<UserSelf | null | 'offline'> {
  const start = now();
  onPhase('loading');
  const slow = setTimeout(() => !signal.aborted && onPhase('waking'), SHOW_WAKING_MS);
  try {
    for (;;) {
      try {
        return await load();
      } catch (e) {
        if (signal.aborted) return 'offline';
        const status = e instanceof ApiError ? e.status : 0;
        if (status >= 400 && status < 500 && status !== 429) return null;
        if (status === 0 || now() - start > WAKE_LIMIT_MS) return cached ?? 'offline';
        onPhase('waking');
        await wait(RETRY_MS);
      }
    }
  } finally {
    clearTimeout(slow);
  }
}
