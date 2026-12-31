import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { MicPipeline, micCaptureKey } from '../../../lib/mic';
import { useCallStore } from '../../../stores/call';
import { MIN_SENSITIVITY, useVoiceSettings } from '../../../stores/voiceSettings';
import { FieldError } from '../modals/AddServerModal';
import { mediaError, useDevices } from './useDevices';

const FLOOR = -80;

/** Elegir micrófono y ver el nivel en directo. El sonido no sale del dispositivo ni se graba. */
export function MicTest({ showDevice = true, secondary = false }: { showDevice?: boolean; secondary?: boolean }) {
  const { settings, update } = useVoiceSettings();
  const { inputs, refresh } = useDevices();
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState('');
  const meter = useRef<HTMLSpanElement>(null);
  const pipeline = useRef<MicPipeline | null>(null);
  const latest = useRef(settings);
  latest.current = settings;
  const captureKey = micCaptureKey(settings);

  const inCall = useCallStore((s) => !!s.active);

  // Antes de abrir el micrófono de prueba: la llamada deja de enviar tu voz.
  useEffect(() => (testing ? useCallStore.getState().beginMicTest() : undefined), [testing]);
  useEffect(() => {
    if (!testing) return;
    let live = true;
    let frame = 0;
    setError('');
    MicPipeline.open(latest.current).then((p) => {
      if (!live) return p.close();
      pipeline.current = p;
      void refresh();
      const draw = () => {
        const pct = Math.max(0, Math.min(100, ((p.level() - FLOOR) / -FLOOR) * 100));
        meter.current?.style.setProperty('--level', `${pct}%`);
        frame = requestAnimationFrame(draw);
      };
      draw();
    }).catch((e) => { if (live) { setError(mediaError(e, 'micrófono')); setTesting(false); } });
    return () => {
      live = false;
      cancelAnimationFrame(frame);
      pipeline.current?.close();
      pipeline.current = null;
      meter.current?.style.setProperty('--level', '0%');
    };
  }, [testing, captureKey, refresh]);
  useEffect(() => pipeline.current?.configure(settings), [settings]);

  const threshold = settings.mode === 'open' && settings.sensitivity > MIN_SENSITIVITY ? ((settings.sensitivity - FLOOR) / -FLOOR) * 100 : null;
  return (
    <div className="grid gap-3">
      {showDevice && (
        <label className="field"><span>Dispositivo de entrada</span>
          <select className="input" value={inputs.some((d) => d.deviceId === settings.inputId) ? settings.inputId : ''} onChange={(e) => update({ inputId: e.target.value })}>
            <option value="">Predeterminado del sistema</option>
            {inputs.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Micrófono ${i + 1}`}</option>)}
          </select>
        </label>
      )}
      <div className="flex items-center gap-3">
        <button type="button" className={testing || secondary ? 'btn-secondary' : 'btn-primary'} onClick={() => setTesting((t) => !t)}><Icon name={testing ? 'close' : 'mic'} size={18} />{testing ? 'Parar prueba' : 'Probar micrófono'}</button>
        <span ref={meter} className="meter" data-on={testing || undefined} role="img" aria-label={testing ? 'Nivel del micrófono en directo' : 'Medidor en espera'}><span />{threshold !== null && <i style={{ left: `${threshold}%` }} />}</span>
      </div>
      {testing && inCall && <p className="hint" role="status">La prueba es privada: en la sala no te oyen hasta que la pares.</p>}
      {error && <FieldError>{error}</FieldError>}
    </div>
  );
}
