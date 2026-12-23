import { create } from 'zustand';

const KEY = 'ezydc:pinned-servers';
function load(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch { return []; }
}
const usePinStore = create<{ pins: string[] }>(() => ({ pins: load() }));

/** Comunidades fijadas, en este dispositivo. */
export const usePins = () => usePinStore((s) => s.pins);
export function togglePin(id: string) {
  const { pins } = usePinStore.getState();
  const next = pins.includes(id) ? pins.filter((x) => x !== id) : [...pins, id];
  usePinStore.setState({ pins: next });
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* dura la sesión */ }
}
