import { create } from 'zustand';

/** Calidades de pantalla. El consumo es el máximo por espectador (bitrate sostenido durante una hora). */
export const SCREEN_QUALITIES = [
  { id: '720p30', label: '720p a 30 fps', width: 1280, height: 720, fps: 30, bitrate: 2_000_000 },
  { id: '720p60', label: '720p a 60 fps', width: 1280, height: 720, fps: 60, bitrate: 3_000_000 },
  { id: '1080p15', label: '1080p a 15 fps', width: 1920, height: 1080, fps: 15, bitrate: 2_500_000 },
  { id: '1080p30', label: '1080p a 30 fps', width: 1920, height: 1080, fps: 30, bitrate: 5_000_000 },
  { id: '1080p60', label: '1080p a 60 fps', width: 1920, height: 1080, fps: 60, bitrate: 8_000_000 },
] as const;
export type ScreenQualityId = (typeof SCREEN_QUALITIES)[number]['id'];
export const RECOMMENDED_QUALITY: ScreenQualityId = '1080p30';

export const screenQuality = (id: ScreenQualityId) => SCREEN_QUALITIES.find((q) => q.id === id)!;
export const gbPerHour = (bitrate: number) => (bitrate * 3600) / 8 / 1e9;

export interface VoiceSettings {
  /** '' = dispositivo predeterminado del sistema. */
  inputId: string;
  outputId: string;
  cameraId: string;
  /** Porcentajes. */
  inputVolume: number;
  outputVolume: number;
  mode: 'open' | 'ptt';
  /** KeyboardEvent.code de la tecla de pulsar para hablar. */
  pttKey: string;
  backgroundPtt: boolean;
  /** Umbral en dBFS para transmitir con la voz abierta. */
  sensitivity: number;
  noiseSuppression: boolean;
  echoCancellation: boolean;
  autoGainControl: boolean;
  mirrorCamera: boolean;
  screen: ScreenQualityId;
  screenPriority: 'detail' | 'motion';
  screenAudio: boolean;
  lightMode: boolean;
  joinMuted: boolean;
  joinCameraOff: boolean;
  /** Sonidos al entrar, salir, compartir pantalla y recibir mensajes. */
  sounds: boolean;
}

export const MIN_SENSITIVITY = -80;
export const MAX_SENSITIVITY = -20;

export const VOICE_DEFAULTS: VoiceSettings = {
  inputId: '',
  outputId: '',
  cameraId: '',
  inputVolume: 100,
  outputVolume: 100,
  mode: 'open',
  pttKey: 'Space',
  backgroundPtt: false,
  sensitivity: MIN_SENSITIVITY,
  noiseSuppression: true,
  echoCancellation: true,
  autoGainControl: true,
  mirrorCamera: true,
  screen: RECOMMENDED_QUALITY,
  screenPriority: 'detail',
  screenAudio: false,
  lightMode: false,
  joinMuted: true,
  joinCameraOff: true,
  sounds: true,
};

const KEY = 'ezydc:voice:v1';

/** Solo acepta valores del tipo y rango esperados: el almacenamiento puede venir manipulado o de otra versión. */
export function parseVoiceSettings(value: unknown): VoiceSettings {
  const out: VoiceSettings = { ...VOICE_DEFAULTS };
  if (!value || typeof value !== 'object') return out;
  const p = value as Record<string, unknown>;
  const range = (v: unknown, min: number, max: number, fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
  for (const k of ['inputId', 'outputId', 'cameraId'] as const) if (typeof p[k] === 'string') out[k] = p[k];
  for (const k of ['noiseSuppression', 'echoCancellation', 'autoGainControl', 'mirrorCamera', 'screenAudio', 'joinMuted', 'joinCameraOff', 'sounds', 'lightMode', 'backgroundPtt'] as const)
    if (typeof p[k] === 'boolean') out[k] = p[k];
  if (typeof p.pttKey === 'string' && p.pttKey) out.pttKey = p.pttKey;
  if (p.mode === 'ptt') out.mode = 'ptt';
  if (p.screenPriority === 'motion') out.screenPriority = 'motion';
  const quality = SCREEN_QUALITIES.find((q) => q.id === p.screen);
  if (quality) out.screen = quality.id;
  out.inputVolume = range(p.inputVolume, 0, 200, out.inputVolume);
  out.outputVolume = range(p.outputVolume, 0, 100, out.outputVolume);
  out.sensitivity = range(p.sensitivity, MIN_SENSITIVITY, MAX_SENSITIVITY, out.sensitivity);
  return out;
}

function load(): VoiceSettings {
  try {
    return parseVoiceSettings(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return { ...VOICE_DEFAULTS };
  }
}

interface VoiceStore {
  settings: VoiceSettings;
  update: (patch: Partial<VoiceSettings>) => void;
  reset: () => void;
}

export const useVoiceSettings = create<VoiceStore>((set, get) => {
  const save = (settings: VoiceSettings) => {
    try {
      localStorage.setItem(KEY, JSON.stringify(settings));
    } catch { /* Sigue valiendo durante la sesión. */ }
    set({ settings });
  };
  return {
    settings: load(),
    update: (patch) => save(parseVoiceSettings({ ...get().settings, ...patch })),
    reset: () => save({ ...VOICE_DEFAULTS }),
  };
});

/** Nombre legible de una tecla ("KeyV" → "V"). */
export function keyLabel(code: string): string {
  const names: Record<string, string> = {
    Space: 'Barra espaciadora', Backquote: 'º', ControlLeft: 'Ctrl izquierdo', ControlRight: 'Ctrl derecho',
    AltLeft: 'Alt izquierdo', AltRight: 'Alt Gr', ShiftLeft: 'Mayús izquierda', ShiftRight: 'Mayús derecha', CapsLock: 'Bloq Mayús',
  };
  return names[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Núm ');
}
