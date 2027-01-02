const KEY = 'ezydc:last-server';

export function rememberServer(id: string) {
  try { localStorage.setItem(KEY, id); } catch { /* preferencia opcional */ }
}
export function lastServer(): string | null {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

const CHANNELS = 'ezydc:last-channels';
const MAX = 100;

function lastChannels(): Record<string, string> {
  try { return (JSON.parse(localStorage.getItem(CHANNELS) ?? '{}') as Record<string, string> | null) ?? {}; } catch { return {}; }
}
/** Último canal de texto abierto en cada comunidad; null lo olvida. */
export function rememberChannel(serverId: string, channelId: string | null) {
  const { [serverId]: _, ...rest } = lastChannels();
  const entries = Object.entries(rest);
  if (channelId) entries.push([serverId, channelId]);
  try { localStorage.setItem(CHANNELS, JSON.stringify(Object.fromEntries(entries.slice(-MAX)))); } catch { /* preferencia opcional */ }
}
/** Entrar en una comunidad: donde lo dejaste, o su portada la primera vez. */
export function communityPath(serverId: string): string {
  const channelId = lastChannels()[serverId];
  return channelId ? `/channels/${serverId}/${channelId}` : `/channels/${serverId}`;
}
