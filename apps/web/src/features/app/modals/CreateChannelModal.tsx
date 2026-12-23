import { type ChannelDto, CreateChannelInput, type ServerDetail } from '@ezydc/shared';
import { type FormEvent, useState } from 'react';
import { useNavigate } from 'react-router';
import { Icon, type IconName } from '../../../components/Icon';
import { Modal } from '../../../components/Modal';
import { api } from '../../../lib/api';
import { queryClient, qk } from '../../../lib/queryClient';
import { errorText } from '../../../stores/ui';
import { FieldError } from './AddServerModal';

const TYPES: { value: 'TEXT' | 'VOICE' | 'ANNOUNCEMENT' | 'CATEGORY'; label: string; icon: IconName }[] = [
  { value: 'TEXT', label: 'Texto', icon: 'tag' },
  { value: 'VOICE', label: 'Voz', icon: 'headphones' },
  { value: 'ANNOUNCEMENT', label: 'Anuncios', icon: 'campaign' },
  { value: 'CATEGORY', label: 'Categoría', icon: 'folder' },
];

export function CreateChannelModal({ server, parentId, onClose }: { server: ServerDetail; parentId: string | null; onClose: () => void }) {
  const navigate = useNavigate();
  const [type, setType] = useState(TYPES[0]!.value);
  const [name, setName] = useState('');
  const [parent, setParent] = useState(parentId);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const categories = server.channels.filter((c) => c.type === 'CATEGORY').sort((a, b) => a.position - b.position);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = CreateChannelInput.safeParse({ name, type, parentId: type === 'CATEGORY' ? null : parent });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Datos no válidos');
    setBusy(true);
    try {
      const ch = await api<ChannelDto>(`/servers/${server.id}/channels`, { method: 'POST', body: parsed.data });
      await queryClient.invalidateQueries({ queryKey: qk.server(server.id) });
      onClose();
      if (ch.type !== 'CATEGORY') navigate(`/channels/${server.id}/${ch.id}`);
    } catch (err) { setError(errorText(err)); setBusy(false); }
  }
  return (
    <Modal title="Crear canal" onClose={onClose} footer={<><button type="button" className="btn-secondary" onClick={onClose}>Cancelar</button><button form="crear-canal" className="btn-primary" disabled={busy || !name.trim()}>{type === 'CATEGORY' ? 'Crear categoría' : 'Crear canal'}</button></>}>
      <form id="crear-canal" onSubmit={(e) => void onSubmit(e)}>
        <div className="choice-grid" role="radiogroup" aria-label="Tipo de canal">
          {TYPES.map((t) => <button type="button" key={t.value} role="radio" aria-checked={type === t.value} className="choice" onClick={() => setType(t.value)}><Icon name={t.icon} size={18} />{t.label}</button>)}
        </div>
        <label className="field mt-4"><span>{type === 'CATEGORY' ? 'Nombre de la categoría' : 'Nombre del canal'}</span><input autoFocus className="input" value={name} onChange={(e) => { setName(e.target.value); setError(''); }} placeholder={type === 'TEXT' ? 'recursos-tipografia' : type === 'VOICE' ? 'Estudio' : ''} maxLength={100} /></label>
        {type !== 'CATEGORY' && categories.length > 0 && (
          <label className="field mt-4"><span>Categoría</span><select className="input" value={parent ?? ''} onChange={(e) => setParent(e.target.value || null)}><option value="">Sin categoría</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        )}
        {error && <FieldError>{error}</FieldError>}
      </form>
    </Modal>
  );
}
