import type { MessageDto } from '@ezydc/shared';

/** La interfaz está en español: se respeta la variante del navegador (hora de 12 o 24 h) si también lo está. */
const LOCALE = navigator.language.startsWith('es') ? navigator.language : 'es';

const timeFmt = new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit' });
const dateFmt = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'short', timeStyle: 'short' });

export function formatTime(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  return d.toDateString() === today.toDateString() ? `Hoy a las ${timeFmt.format(d)}` : dateFmt.format(d);
}

export function shortTime(iso: string): string {
  return timeFmt.format(new Date(iso));
}

export function initials(name: string): string {
  const words = name.split(/[\s_.-]+/).filter(Boolean);
  const main = words.filter((w) => !/^(de|del|la|el|los|las|y)$/i.test(w));
  return (main.length ? main : words)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
}

/** Color estable por id (avatares sin imagen). */
export function colorFor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return `hsl(${h % 360} 55% 45%)`;
}

export const displayName = (u: { displayName: string | null; username: string } | null): string =>
  u ? (u.displayName ?? u.username) : 'Usuario eliminado';

const dayFmt = new Intl.DateTimeFormat(LOCALE, { weekday: 'short' });
const shortDateFmt = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short' });
const DAY = 86_400_000;

/** Marca breve para listas: "17:42", "Ayer", "mar", "12 oct". */
export function listTime(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = today.getTime() - d.getTime();
  if (diff <= 0) return timeFmt.format(d);
  if (diff <= DAY) return 'Ayer';
  return diff <= 6 * DAY ? dayFmt.format(d) : shortDateFmt.format(d);
}

const relFmt = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'auto', style: 'short' });
/** "hace 8 min", "hace 2 h", "ayer". */
export function relativeTime(iso: string): string {
  const s = (new Date(iso).getTime() - Date.now()) / 1000;
  if (s > -60) return 'ahora';
  if (s > -3600) return relFmt.format(Math.round(s / 60), 'minute');
  if (s > -86_400) return relFmt.format(Math.round(s / 3600), 'hour');
  return relFmt.format(Math.round(s / 86_400), 'day');
}

/** Fecha contenida en un UUIDv7 (los ids de mensaje lo son). */
export const uuidTime = (id: string): string => new Date(parseInt(id.replace('-', '').slice(0, 12), 16)).toISOString();

const dateSepFmt = new Intl.DateTimeFormat(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' });
export function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return 'Hoy';
  if (d.toDateString() === new Date(today.getTime() - DAY).toDateString()) return 'Ayer';
  return dateSepFmt.format(d);
}

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Texto de un mensaje sin marcas internas de menciones ni emojis. */
export const plainText = (m: Pick<MessageDto, 'content' | 'mentions'>): string =>
  m.content
    .replace(/<@([0-9a-f-]{36})>/g, (_, id: string) => '@' + displayName(m.mentions.find((u) => u.id === id) ?? { displayName: 'usuario', username: '' }))
    .replace(/<@&[0-9a-f-]{36}>/g, '@rol')
    .replace(/<a?:(\w+):[0-9a-f-]{36}>/g, ':$1:');

/** 65 000 ms → "1:05"; a partir de una hora, "1:01:05". */
export function callTime(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor(s / 60) % 60;
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}
