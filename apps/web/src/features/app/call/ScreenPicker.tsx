import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../../../components/Icon';
import { Modal } from '../../../components/Modal';
import { desktop, type ScreenSource } from '../../../lib/desktop';
import { useVoiceSettings } from '../../../stores/voiceSettings';
import { Toggle } from '../settings/SettingsShell';

const KINDS: { id: ScreenSource['kind']; label: string; empty: string }[] = [
  { id: 'screen', label: 'Pantallas', empty: 'No se ha encontrado ninguna pantalla.' },
  { id: 'window', label: 'Ventanas', empty: 'No hay ventanas abiertas. Las minimizadas no aparecen.' },
];

/** Solo en el programa de Windows: en un navegador, el selector lo pone el propio navegador. */
export function ScreenPicker({ onDone, direct = false }: { direct?: boolean; onDone: (choice: { id: string; audio: boolean } | null) => void }) {
  const { settings, update } = useVoiceSettings();
  const [kind, setKind] = useState<ScreenSource['kind']>('screen');
  const [picked, setPicked] = useState<string | null>(null);
  const { data, isError } = useQuery({ queryKey: ['screen-sources'], queryFn: () => desktop!.listSources(), refetchInterval: 3_000, gcTime: 0, staleTime: 0 });
  const list = data?.filter((s) => s.kind === kind) ?? [];
  const id = list.some((s) => s.id === picked) ? picked : (list[0]?.id ?? null);
  const share = (source: string) => onDone({ id: source, audio: !direct && settings.screenAudio });

  return createPortal(
    <Modal title={direct ? "Compartir pantalla directo" : "Compartir pantalla"} size="modal-picker" onClose={() => onDone(null)} footer={
      <>
        {!direct && <label className="picker-audio"><Toggle label="Incluir el sonido del ordenador" checked={settings.screenAudio} onChange={(screenAudio) => update({ screenAudio })} /><span>Incluir el sonido del ordenador</span></label>}
        <button type="button" className="btn-secondary" onClick={() => onDone(null)}>Cancelar</button>
        <button type="button" className="btn-primary" disabled={!id} onClick={() => id && share(id)}>Compartir</button>
      </>
    }>
      <div className="picker-tabs" role="tablist" aria-label="Qué compartir">
        {KINDS.map((k) => <button key={k.id} type="button" role="tab" aria-selected={kind === k.id} onClick={() => setKind(k.id)}>{k.label}</button>)}
      </div>
      {isError ? <p className="notice notice-danger" role="alert"><Icon name="error" />No se pudieron cargar las pantallas.</p>
        : !data ? <p className="hint" role="status">Buscando pantallas y ventanas…</p>
        : !list.length ? <p className="hint">{KINDS.find((k) => k.id === kind)!.empty}</p>
        : (
          <div className="picker-grid" role="radiogroup" aria-label={KINDS.find((k) => k.id === kind)!.label}>
            {list.map((s) => (
              <button key={s.id} type="button" role="radio" aria-checked={s.id === id} onClick={() => setPicked(s.id)} onDoubleClick={() => share(s.id)}>
                <img src={s.thumbnail} alt="" /><span>{s.name}</span>
              </button>
            ))}
          </div>
        )}
    </Modal>,
    document.body,
  );
}
