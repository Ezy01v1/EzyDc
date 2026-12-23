const KEY = 'ezydc:last-server';

export function rememberServer(id: string) {
  try { localStorage.setItem(KEY, id); } catch { /* preferencia opcional */ }
}
export function lastServer(): string | null {
  try { return localStorage.getItem(KEY); } catch { return null; }
}
