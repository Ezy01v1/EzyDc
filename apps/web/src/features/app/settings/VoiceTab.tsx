import { desktop } from '../../../lib/desktop';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { gbPerHour, keyLabel, MAX_SENSITIVITY, MIN_SENSITIVITY, RECOMMENDED_QUALITY, SCREEN_QUALITIES, useVoiceSettings } from '../../../stores/voiceSettings';
import { MicTest } from '../call/MicTest';
import { canPickOutput, mediaError, useDevices } from '../call/useDevices';
import { FieldError } from '../modals/AddServerModal';
import { SettingsHeader, SwitchRow } from './SettingsShell';

const gb = new Intl.NumberFormat('es', { maximumFractionDigits: 2 });

function DeviceSelect({ label, value, devices, fallback, disabled, hint, onChange }: { label: string; value: string; devices: MediaDeviceInfo[]; fallback: string; disabled?: boolean; hint?: string; onChange: (id: string) => void }) {
  return (
    <label className="field"><span>{label}</span>
      <select className="input" disabled={disabled} value={devices.some((d) => d.deviceId === value) ? value : ''} onChange={(e) => onChange(e.target.value)}>
        <option value="">Predeterminado del sistema</option>
        {devices.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `${fallback} ${i + 1}`}</option>)}
      </select>
      {hint && <small>{hint}</small>}
    </label>
  );
}

function Slider({ label, value, min, max, unit = ' %', onChange }: { label: string; value: number; min: number; max: number; unit?: string; onChange: (v: number) => void }) {
  return <label className="field"><span className="flex justify-between">{label}<output>{value}{unit}</output></span><input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} /></label>;
}

export function VoiceTab() {
  const { settings: s, update, reset } = useVoiceSettings();
  const { inputs, outputs, cameras } = useDevices();
  const unnamed = inputs.length > 0 && inputs.every((d) => !d.label);
  return (
    <>
      <SettingsHeader title="Voz y vídeo" action={<button className="btn-secondary btn-sm" onClick={reset}><Icon name="history" size={18} />Restablecer</button>}>Se guarda en este dispositivo y se aplica también durante una llamada.</SettingsHeader>

      <section className="card settings-card">
        <h2>Audio</h2>
        {unnamed && <p className="notice"><Icon name="info" />Prueba el micrófono una vez para que el navegador nos deje ver el nombre de tus dispositivos.</p>}
        <div className="two-columns">
          <div className="grid content-start gap-4">
            <DeviceSelect label="Micrófono" value={s.inputId} devices={inputs} fallback="Micrófono" onChange={(inputId) => update({ inputId })} />
            <Slider label="Volumen de entrada" value={s.inputVolume} min={0} max={200} onChange={(inputVolume) => update({ inputVolume })} />
            <MicTest showDevice={false} />
          </div>
          <div className="grid content-start gap-4">
            <DeviceSelect label="Altavoces" value={s.outputId} devices={outputs} fallback="Altavoz" disabled={!canPickOutput} hint={canPickOutput ? undefined : 'Este navegador usa siempre la salida del sistema.'} onChange={(outputId) => update({ outputId })} />
            <Slider label="Volumen de salida" value={s.outputVolume} min={0} max={100} onChange={(outputVolume) => update({ outputVolume })} />
            <SpeakerTest outputId={s.outputId} volume={s.outputVolume} />
          </div>
        </div>
      </section>

      <section className="card settings-card">
        <h2>Cómo hablas</h2>
        <div className="choice-grid" role="radiogroup" aria-label="Cómo hablas">
          <button role="radio" aria-checked={s.mode === 'open'} className="choice choice-tall" onClick={() => update({ mode: 'open' })}><strong>Voz abierta</strong><small>Te oyen siempre que el micrófono esté encendido.</small></button>
          <button role="radio" aria-checked={s.mode === 'ptt'} className="choice choice-tall" onClick={() => update({ mode: 'ptt' })}><strong>Pulsar para hablar</strong><small>Solo te oyen mientras mantienes una tecla.</small></button>
        </div>
        {s.mode === 'ptt' ? <>
          <KeyPicker value={s.pttKey} onChange={(pttKey) => update({ pttKey })} />
          {desktop?.setPtt && <SwitchRow title="Pulsar para hablar fuera de ezyDC" checked={s.backgroundPtt} onChange={(backgroundPtt) => update({ backgroundPtt })}>Usa la tecla asignada en Windows mientras juegas, con el micrófono de la llamada encendido.</SwitchRow>}
        </> : (
          <label className="field"><span className="flex justify-between">Sensibilidad<output>{s.sensitivity <= MIN_SENSITIVITY ? 'Transmitir siempre' : `${s.sensitivity} dB`}</output></span>
            <input type="range" min={MIN_SENSITIVITY} max={MAX_SENSITIVITY} value={s.sensitivity} onChange={(e) => update({ sensitivity: Number(e.target.value) })} />
            <small>Más a la derecha hace falta hablar más alto. Prueba el micrófono: la marca del medidor es el límite.</small></label>
        )}
      </section>

      <section className="card settings-card">
        <h2>Rendimiento</h2>
        <SwitchRow title="Modo ligero" checked={s.lightMode} onChange={(lightMode) => update({ lightMode })}>Reduce las animaciones y apaga tus vistas previas de cámara y pantalla durante la llamada.</SwitchRow>
      </section>

      <section className="card settings-card">
        <h2>Mejoras de voz</h2>
        <SwitchRow title="Supresión de ruido" checked={s.noiseSuppression} onChange={(noiseSuppression) => update({ noiseSuppression })}>Reduce ventiladores, teclados y ruido de fondo.</SwitchRow>
        <SwitchRow title="Cancelación de eco" checked={s.echoCancellation} onChange={(echoCancellation) => update({ echoCancellation })}>Evita que tus altavoces vuelvan a entrar por el micrófono.</SwitchRow>
        <SwitchRow title="Volumen automático" checked={s.autoGainControl} onChange={(autoGainControl) => update({ autoGainControl })}>Iguala tu voz si hablas más cerca o más lejos.</SwitchRow>
      </section>

      <section className="card settings-card">
        <h2>Cámara</h2>
        <div className="two-columns">
          <CameraTest cameraId={s.cameraId} mirror={s.mirrorCamera} />
          <div className="grid content-start gap-4">
            <DeviceSelect label="Cámara" value={s.cameraId} devices={cameras} fallback="Cámara" onChange={(cameraId) => update({ cameraId })} />
            <SwitchRow title="Reflejar mi vídeo" checked={s.mirrorCamera} onChange={(mirrorCamera) => update({ mirrorCamera })}>Solo cambia cómo te ves tú, no lo que ven los demás.</SwitchRow>
          </div>
        </div>
      </section>

      <section className="card settings-card">
        <h2>Compartir pantalla</h2>
        <div className="quality-list" role="radiogroup" aria-label="Calidad de la pantalla">
          {SCREEN_QUALITIES.map((q) => (
            <button key={q.id} role="radio" aria-checked={s.screen === q.id} onClick={() => update({ screen: q.id })}>
              <span className="radio" /><strong>{q.label}</strong>{q.id === RECOMMENDED_QUALITY && <span className="tag tag-accent">Recomendada</span>}<small>{gb.format(gbPerHour(q.bitrate))} GB por hora</small>
            </button>
          ))}
        </div>
        <p className="hint">Consumo máximo por cada persona que mira. Si la pantalla se mueve poco, gasta menos.</p>
        <h3>Prioridad</h3>
        <div className="choice-grid" role="radiogroup" aria-label="Prioridad al compartir">
          <button role="radio" aria-checked={s.screenPriority === 'detail'} className="choice choice-tall" onClick={() => update({ screenPriority: 'detail' })}><strong>Texto nítido</strong><small>Para documentos, código y presentaciones.</small></button>
          <button role="radio" aria-checked={s.screenPriority === 'motion'} className="choice choice-tall" onClick={() => update({ screenPriority: 'motion' })}><strong>Movimiento fluido</strong><small>Para juegos y vídeos.</small></button>
        </div>
        <SwitchRow title="Incluir el sonido" checked={s.screenAudio} onChange={(screenAudio) => update({ screenAudio })}>Comparte también el audio de la pestaña o del sistema, si tu navegador lo permite.</SwitchRow>
      </section>

      <section className="card settings-card">
        <h2>Sonidos</h2>
        <SwitchRow title="Sonidos de la app" checked={s.sounds} onChange={(sounds) => update({ sounds })}>Al entrar o salir alguien, al compartir pantalla y al llegar un mensaje.</SwitchRow>
      </section>

      <section className="card settings-card">
        <h2>Al entrar en una sala</h2>
        <SwitchRow title="Micrófono apagado" checked={s.joinMuted} onChange={(joinMuted) => update({ joinMuted })}>Entras en silencio hasta que lo enciendas.</SwitchRow>
        <SwitchRow title="Cámara apagada" checked={s.joinCameraOff} onChange={(joinCameraOff) => update({ joinCameraOff })}>Nadie te ve hasta que la enciendas.</SwitchRow>
      </section>
    </>
  );
}

function KeyPicker({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  const [listening, setListening] = useState(false);
  useEffect(() => {
    if (!listening) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code && e.code !== 'Escape') onChange(e.code);
      setListening(false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [listening, onChange]);
  return (
    <div className="field"><span>Tecla asignada</span>
      <span className="flex gap-2"><span className="input" aria-live="polite">{listening ? 'Pulsa una tecla… (Esc cancela)' : keyLabel(value)}</span><button className="btn-secondary" onClick={() => setListening(!listening)}>{listening ? 'Cancelar' : 'Cambiar'}</button></span>
      <small>En primer plano, la tecla se ignora mientras estás escribiendo.</small>
    </div>
  );
}

function SpeakerTest({ outputId, volume }: { outputId: string; volume: number }) {
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  async function play() {
    setPlaying(true);
    setError('');
    const ctx = new AudioContext();
    try {
      const dest = ctx.createMediaStreamDestination();
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(dest);
      // Tres notas suaves.
      [523, 659, 784].forEach((f, i) => {
        const o = ctx.createOscillator();
        o.frequency.value = f;
        o.connect(gain);
        const t = ctx.currentTime + 0.1 + i * 0.28;
        gain.gain.setTargetAtTime(0.22, t, 0.02);
        gain.gain.setTargetAtTime(0, t + 0.16, 0.05);
        o.start(t);
        o.stop(t + 0.27);
      });
      const audio = new Audio();
      audio.srcObject = dest.stream;
      audio.volume = volume / 100;
      if (outputId && canPickOutput) await audio.setSinkId(outputId);
      await audio.play();
      await new Promise((r) => setTimeout(r, 1200));
      audio.pause();
    } catch { setError('No se pudo reproducir en esa salida.'); } finally { void ctx.close(); setPlaying(false); }
  }
  return <><button type="button" className="btn-secondary justify-self-start" disabled={playing} onClick={() => void play()}><Icon name="volume_up" size={18} />{playing ? 'Sonando…' : 'Probar altavoces'}</button>{error && <FieldError>{error}</FieldError>}</>;
}

function CameraTest({ cameraId, mirror }: { cameraId: string; mirror: boolean }) {
  const { refresh } = useDevices();
  const [on, setOn] = useState(false);
  const [error, setError] = useState('');
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    let stream: MediaStream | undefined;
    setError('');
    navigator.mediaDevices.getUserMedia({ video: { ...(cameraId ? { deviceId: { ideal: cameraId } } : {}), width: { ideal: 1280 }, height: { ideal: 720 } } })
      .then((m) => {
        if (!live) return m.getTracks().forEach((t) => t.stop());
        stream = m;
        if (ref.current) ref.current.srcObject = m;
        void refresh();
      })
      .catch((e) => { if (live) { setError(mediaError(e, 'cámara')); setOn(false); } });
    return () => { live = false; stream?.getTracks().forEach((t) => t.stop()); };
  }, [on, cameraId, refresh]);
  return (
    <div className="grid gap-3">
      <div className="camera-preview">{on ? <video ref={ref} autoPlay playsInline muted data-mirror={mirror || undefined} /> : <span><Icon name="videocam_off" size={26} />Vista previa apagada</span>}</div>
      <button type="button" className="btn-secondary justify-self-start" onClick={() => setOn(!on)}><Icon name={on ? 'close' : 'videocam'} size={18} />{on ? 'Apagar' : 'Probar cámara'}</button>
      {error && <FieldError>{error}</FieldError>}
    </div>
  );
}
