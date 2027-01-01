/** Preferencias pequeñas que se guardan en este dispositivo: borradores y volumen de cada persona. */
const MAX = 200;

function read<T>(key: string): Record<string, T> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, T>) : {};
  } catch {
    return {};
  }
}
/** Guarda o quita una entrada; la más reciente queda al final y las más antiguas se descartan. */
function write<T>(key: string, id: string, value: T | null) {
  const { [id]: _old, ...rest } = read<T>(key);
  const next = Object.entries(value === null ? rest : { ...rest, [id]: value }).slice(-MAX);
  try {
    if (next.length) localStorage.setItem(key, JSON.stringify(Object.fromEntries(next)));
    else localStorage.removeItem(key);
  } catch {
    /* sin espacio o bloqueado: se pierde al recargar */
  }
}

const draftsKey = (userId: string) => `ezydc:drafts:${userId}`;
export const loadDraft = (userId: string | undefined, channelId: string): string => {
  const draft = userId ? read<unknown>(draftsKey(userId))[channelId] : '';
  return typeof draft === 'string' ? draft : '';
};
export function saveDraft(userId: string | undefined, channelId: string, text: string) {
  if (userId && loadDraft(userId, channelId) !== text) write(draftsKey(userId), channelId, text.trim() ? text : null);
}
export const clearDrafts = (userId: string) => localStorage.removeItem(draftsKey(userId));

export interface PersonVolume { voice?: number; screen?: number }
const VOLUMES = 'ezydc:person-volumes';
const level = (v: unknown) => (typeof v === 'number' && v >= 0 && v < 100 ? v : undefined);
export function loadVolumes(): Record<string, PersonVolume> {
  return Object.fromEntries(Object.entries(read<PersonVolume | null>(VOLUMES)).map(([id, v]) => [id, { voice: level(v?.voice), screen: level(v?.screen) }]));
}
export const saveVolume = (id: string, v: PersonVolume) =>
  write<PersonVolume>(VOLUMES, id, level(v.voice) === undefined && level(v.screen) === undefined ? null : v);
