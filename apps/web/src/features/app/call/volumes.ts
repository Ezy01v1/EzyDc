import { Track } from 'livekit-client';

/** Volumen de lo que se oye de una persona (0-100); lo que falta vale 100. */
export interface PersonVolume { voice?: number; screen?: number }
interface Listener { identity: string; setVolume(volume: number, source: Track.Source.Microphone | Track.Source.ScreenShareAudio): void }

/** La voz y el sonido de la pantalla compartida van por separado; el volumen de salida afecta a los dos. */
export function applyVolume(p: Listener, volumes: Record<string, PersonVolume>, output: number) {
  const { voice = 100, screen = 100 } = volumes[p.identity] ?? {};
  p.setVolume((output / 100) * (voice / 100), Track.Source.Microphone);
  p.setVolume((output / 100) * (screen / 100), Track.Source.ScreenShareAudio);
}
