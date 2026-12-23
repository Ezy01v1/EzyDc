/** Minúsculas y sin tildes, letra a letra, para poder resaltar sobre el texto original. */
export const normalize = (s: string) =>
  [...s.normalize('NFC')].map((c) => { const b = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); return b.length === c.length ? b : c; }).join('').trimStart();

const KEY = 'ezydc:recent-searches';
export function loadRecentSearches(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 5) : [];
  } catch { return []; }
}
export function addRecentSearch(q: string) {
  if (q.length < 2) return;
  try { localStorage.setItem(KEY, JSON.stringify([q, ...loadRecentSearches().filter((x) => x !== q)].slice(0, 5))); } catch { /* opcional */ }
}
export function clearRecentSearches() {
  try { localStorage.removeItem(KEY); } catch { /* opcional */ }
}
