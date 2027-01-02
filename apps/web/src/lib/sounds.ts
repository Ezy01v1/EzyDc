import { useVoiceSettings } from '../stores/voiceSettings';

/** [frecuencia en Hz, inicio en segundos]. Se generan al vuelo: no hay archivos que descargar. */
const SOUNDS = {
  join: [[523, 0], [784, 0.1]],
  leave: [[659, 0], [440, 0.1]],
  screenOn: [[587, 0], [740, 0.08], [988, 0.16]],
  screenOff: [[740, 0], [554, 0.09]],
  message: [[880, 0], [1175, 0.07]],
  ring: [[659, 0], [880, 0.18], [659, 0.5], [880, 0.68]],
  ringback: [[440, 0], [440, 0.22]],
} as const satisfies Record<string, readonly (readonly [number, number])[]>;
export type SoundName = keyof typeof SOUNDS;

let ctx: (AudioContext & { setSinkId?: (id: string) => Promise<void> }) | null = null;
let last = 0;

export function playSound(name: SoundName): void {
  const { sounds, outputVolume, outputId } = useVoiceSettings.getState().settings;
  if (!sounds || !outputVolume) return;
  // Varias entradas a la vez suenan una sola vez.
  const now = performance.now();
  if (now - last < 120) return;
  last = now;
  void (async () => {
    try {
      ctx ??= new AudioContext();
      if (ctx.state === 'suspended') await ctx.resume();
      await ctx.setSinkId?.(outputId).catch(() => {});
      for (const [freq, at] of SOUNDS[name]) {
        const t = ctx.currentTime + 0.02 + at;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.14 * (outputVolume / 100), t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.24);
      }
    } catch { /* sin permiso de sonido todavía */ }
  })();
}
