import type { CSSProperties } from 'react';
import { ICONS } from './icons';

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 20, className = '', style }: { name: IconName; size?: number; className?: string; style?: CSSProperties }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 -960 960 960" width={size} height={size} fill="currentColor" className={`ezy-icon ${className}`} style={style}>
      <path d={ICONS[name]} />
    </svg>
  );
}
