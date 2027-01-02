import { create } from 'zustand';

const KEY = 'ezydc:music-volume';
export const DEFAULT_MUSIC_VOLUME = 40;
/** Casi en silencio no se arrastra a la siguiente vez: parecería que la música no funciona. */
const MIN_REMEMBERED = 5;

export function rememberedVolume(saved: string | null): number {
  const v = saved === null ? NaN : Number(saved);
  return v >= MIN_REMEMBERED && v <= 100 ? v : DEFAULT_MUSIC_VOLUME;
}

/** Volumen de la música, solo para ti. */
export const useMusicVolume = create<{ volume: number; setVolume: (v: number) => void }>((set) => ({
  volume: rememberedVolume(localStorage.getItem(KEY)),
  setVolume: (volume) => {
    set({ volume });
    try { localStorage.setItem(KEY, String(volume)); } catch { /* sin espacio */ }
  },
}));
