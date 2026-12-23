import { create } from 'zustand';

export const ACCENTS = [
  { id: 'mint', label: 'Turquesa', color: '#14b8a6' },
  { id: 'violet', label: 'Violeta', color: '#b4a0fa' },
  { id: 'coral', label: 'Coral', color: '#f2a18b' },
] as const;
export type Accent = typeof ACCENTS[number]['id'] | 'custom';
export type Theme = 'dark' | 'light';
export const FONT_SCALES = [0.9, 1, 1.1, 1.2] as const;
interface Preferences { accent: Accent; theme: Theme; customColor: string; fontScale: number }
const KEY = 'ezydc:appearance:v2';
const defaults: Preferences = { accent: 'mint', theme: 'dark', customColor: '#14b8a6', fontScale: 1 };
const isAccent = (value: unknown): value is Accent => value === 'custom' || ACCENTS.some((a) => a.id === value);
function savedPreferences(): Preferences {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (value && typeof value === 'object') {
      const p = value as Partial<Preferences>;
      return {
        accent: isAccent(p.accent) ? p.accent : defaults.accent,
        theme: p.theme === 'light' ? 'light' : 'dark',
        customColor: typeof p.customColor === 'string' && /^#[\da-f]{6}$/i.test(p.customColor) ? p.customColor : defaults.customColor,
        fontScale: FONT_SCALES.some((s) => s === p.fontScale) ? p.fontScale! : 1,
      };
    }
    const old: unknown = JSON.parse(localStorage.getItem('ezydc:appearance:v1') ?? 'null');
    if (isAccent(old)) return { ...defaults, accent: old };
  } catch { /* Storage bloqueado o datos inválidos: conservar valores iniciales. */ }
  return { ...defaults };
}

/** Ajusta la luminosidad para mantener el acento legible sobre los paneles. */
function accessibleColor(hex: string, theme: Theme): string {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const luminance = (colors: number[]) => colors.reduce((sum, v, i) => {
    const s = v / 255;
    return sum + (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4) * [0.2126, 0.7152, 0.0722][i]!;
  }, 0);
  const bg = theme === 'light' ? luminance([228, 228, 231]) : luminance([43, 55, 58]);
  for (let step = 0; step <= 100; step++) {
    const t = step / 100;
    const candidate = rgb.map((v) => Math.round(v + ((theme === 'light' ? 0 : 255) - v) * t));
    const l = luminance(candidate);
    if ((Math.max(l, bg) + 0.05) / (Math.min(l, bg) + 0.05) >= 4.5) return '#' + candidate.map((v) => v.toString(16).padStart(2, '0')).join('');
  }
  return theme === 'light' ? '#000000' : '#ffffff';
}
function apply(p: Preferences) {
  const root = document.documentElement;
  root.dataset.accent = p.accent;
  root.dataset.theme = p.theme;
  root.style.setProperty('--font-scale', String(p.fontScale));
  if (p.accent === 'custom') {
    root.style.setProperty('--accent', accessibleColor(p.customColor, p.theme));
    root.style.setProperty('--accent-fill', 'var(--accent)');
    root.style.setProperty('--accent-foreground', p.theme === 'light' ? '#ffffff' : '#10171a');
  } else {
    root.style.removeProperty('--accent');
    root.style.removeProperty('--accent-fill');
    root.style.removeProperty('--accent-foreground');
  }
}
const initial = savedPreferences();
apply(initial);
export const useAppearance = create<Preferences & {
  setAccent: (accent: Accent) => void;
  setTheme: (theme: Theme) => void;
  setCustomColor: (color: string) => void;
  setFontScale: (scale: number) => void;
  reset: () => void;
}>((set, get) => {
  function update(patch: Partial<Preferences>) {
    const current = get();
    const next: Preferences = { accent: current.accent, theme: current.theme, customColor: current.customColor, fontScale: current.fontScale, ...patch };
    apply(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* Disponible durante la sesión aunque no pueda guardarse. */ }
    set(next);
  }
  return {
    ...initial,
    setAccent: (accent) => update({ accent }),
    setTheme: (theme) => update({ theme }),
    setCustomColor: (customColor) => { if (/^#[\da-f]{6}$/i.test(customColor)) update({ customColor, accent: 'custom' }); },
    setFontScale: (fontScale) => { if (FONT_SCALES.some((s) => s === fontScale)) update({ fontScale }); },
    reset: () => update(defaults),
  };
});
