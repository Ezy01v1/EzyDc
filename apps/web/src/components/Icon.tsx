import type { CSSProperties } from 'react';

const paths = {
  search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4 4" /></>,
  chat: <><path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 3V6a2 2 0 0 1 2-2Z" /><path d="M7 9h10M7 13h6" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2 20v-2a6 6 0 0 1 12 0v2M16 5a3.5 3.5 0 0 1 0 7M17 15a5 5 0 0 1 5 5" /></>,
  bell: <path d="M5 16h14l-2-4V9a5 5 0 0 0-10 0v3l-2 4ZM10 20h4" />,
  muted: <><path d="m3 3 18 18M7 7v5l-2 4h12M17 12V9a5 5 0 0 0-7-4M10 20h4" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="m9 3-1 3-3 1-2 3 2 2-1 4 3 2 3-1 2 4 3-1 1-3 4-1 1-3-3-2 1-4-3-2-3 1-2-3Z" /></>,
  send: <path d="m21 3-7 18-4-7-7-4L21 3ZM10 14l6-6" />,
  smile: <><circle cx="12" cy="12" r="9" /><path d="M8 14a4 4 0 0 0 8 0M8 9h.01M16 9h.01" /></>,
  thread: <path d="M4 4h12v9H9l-5 4V4ZM12 16h5l4 4V9h-2" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  chevron: <path d="m7 10 5 5 5-5" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  palette: <><path d="M12 3a9 9 0 1 0 0 18h2a2 2 0 0 0 1-4 2 2 0 0 1 1-4h2a3 3 0 0 0 3-3c0-4-4-7-9-7Z" /><path d="M7 9h.01M11 6h.01M16 7h.01M6 14h.01" /></>,
  logout: <path d="M9 4H4v16h5M13 8l4 4-4 4M8 12h13" />,
  hash: <path d="m9 3-3 18M18 3l-3 18M3 9h18M2 15h18" />,
  volume: <><path d="m11 4-6 5H2v6h3l6 5V4ZM15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14" /></>,
  megaphone: <><path d="m3 10 17-6v16L3 14v-4ZM7 15l2 6h3l-2-5" /></>,
  check: <path d="m5 12 4 4L19 6" />,
} as const;

export type IconName = keyof typeof paths;
export function Icon({ name, size = 20, className = '', style }: { name: IconName; size?: number; className?: string; style?: CSSProperties }) {
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" className={`ezy-icon ${className}`} style={style}>{paths[name]}</svg>;
}
