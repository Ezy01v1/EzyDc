import type { VoiceSettings } from '../stores/voiceSettings';
import { MIN_SENSITIVITY } from '../stores/voiceSettings';

const HOLD_MS = 350; // evita cortar finales de palabra

export function micConstraints(s: VoiceSettings): MediaTrackConstraints {
  return {
    ...(s.inputId ? { deviceId: { ideal: s.inputId } } : {}),
    noiseSuppression: s.noiseSuppression,
    echoCancellation: s.echoCancellation,
    autoGainControl: s.autoGainControl,
  };
}

/**
 * Micrófono → volumen → puerta (sensibilidad o pulsar para hablar) → pista que se publica.
 * El navegador no permite cambiar el volumen de entrada de otra forma.
 */
export class MicPipeline {
  private readonly gain: GainNode;
  private readonly gate: GainNode;
  private readonly analyser: AnalyserNode;
  private readonly samples: Float32Array<ArrayBuffer>;
  private readonly timer: number;
  private lastLoud = 0;
  private held = false;
  private silenced = false;
  readonly track: MediaStreamTrack;

  private constructor(
    private readonly ctx: AudioContext,
    private readonly stream: MediaStream,
    private settings: VoiceSettings,
  ) {
    const source = ctx.createMediaStreamSource(stream);
    const out = ctx.createMediaStreamDestination();
    this.gain = ctx.createGain();
    this.gate = ctx.createGain();
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.samples = new Float32Array(this.analyser.fftSize);
    source.connect(this.gain).connect(this.analyser);
    this.gain.connect(this.gate).connect(out);
    this.track = out.stream.getAudioTracks()[0]!;
    this.configure(settings);
    this.timer = window.setInterval(() => this.updateGate(), 50);
  }

  static async open(settings: VoiceSettings): Promise<MicPipeline> {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: micConstraints(settings) });
    try {
      const ctx = new AudioContext();
      await ctx.resume();
      return new MicPipeline(ctx, stream, settings);
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop());
      throw e;
    }
  }

  /** Cambios que no exigen volver a pedir el micrófono. */
  configure(settings: VoiceSettings): void {
    this.settings = settings;
    this.gain.gain.value = settings.inputVolume / 100;
    this.updateGate();
  }

  setHeld(held: boolean): void {
    this.held = held;
    this.updateGate();
  }

  /** Durante la prueba de micrófono no sale nada hacia la sala. */
  setSilenced(silenced: boolean): void {
    this.silenced = silenced;
    this.updateGate();
  }

  /** Nivel actual en dBFS (después del volumen de entrada). */
  level(): number {
    this.analyser.getFloatTimeDomainData(this.samples);
    let sum = 0;
    for (const v of this.samples) sum += v * v;
    return 20 * Math.log10(Math.sqrt(sum / this.samples.length) || 1e-6);
  }

  private updateGate(): void {
    const { mode, sensitivity } = this.settings;
    let open: boolean;
    if (this.silenced) open = false;
    else if (mode === 'ptt') open = this.held;
    // En segundo plano el navegador ralentiza los temporizadores: mejor no cortar la voz.
    else if (sensitivity <= MIN_SENSITIVITY || document.hidden) open = true;
    else {
      const now = performance.now();
      if (this.level() >= sensitivity) this.lastLoud = now;
      open = now - this.lastLoud < HOLD_MS;
    }
    this.gate.gain.setTargetAtTime(open ? 1 : 0, this.ctx.currentTime, 0.015);
  }

  close(): void {
    window.clearInterval(this.timer);
    this.stream.getTracks().forEach((t) => t.stop());
    this.track.stop();
    void this.ctx.close().catch(() => {});
  }
}

/** Cambios que obligan a reabrir el micrófono. */
export const micCaptureKey = (s: VoiceSettings) =>
  [s.inputId, s.noiseSuppression, s.echoCancellation, s.autoGainControl].join('|');

export const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
