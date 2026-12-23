import type { DmChannelDto, UserPublic } from '@ezydc/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Avatar } from '../../../components/Avatar';
import { Icon } from '../../../components/Icon';
import { Modal } from '../../../components/Modal';
import { ListSkeleton } from '../../../components/States';
import { api } from '../../../lib/api';
import { displayName } from '../../../lib/format';
import { qk } from '../../../lib/queryClient';
import { normalize } from '../../../lib/search';
import { errorText } from '../../../stores/ui';
import { FieldError } from '../modals/AddServerModal';

const MAX_RECIPIENTS = 9;

/** Abre (o reutiliza) un DM, o crea un grupo si eliges a varias personas. */
export async function openDm(recipientIds: string[], name?: string): Promise<DmChannelDto> {
  return api<DmChannelDto>('/users/me/channels', { method: 'POST', body: { recipientIds, ...(name ? { name } : {}) } });
}

export function NewDmModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [selected, setSelected] = useState<string[]>([]);
  const [filter, setFilter] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { data: contacts = [], isPending } = useQuery({ queryKey: ['contacts'], queryFn: () => api<UserPublic[]>('/users/me/contacts') });
  const visible = contacts.filter((u) => normalize(`${u.username} ${u.displayName ?? ''}`).includes(normalize(filter)));
  const isGroup = selected.length > 1;
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length < MAX_RECIPIENTS ? [...s, id] : s));

  async function create() {
    setBusy(true);
    setError('');
    try {
      const dm = await openDm(selected, isGroup ? name.trim() || undefined : undefined);
      await qc.invalidateQueries({ queryKey: qk.dms });
      onClose();
      navigate(`/channels/@me/${dm.id}`);
    } catch (e) { setError(errorText(e)); setBusy(false); }
  }
  return (
    <Modal title="Nuevo mensaje" onClose={onClose} footer={<><button className="btn-secondary" onClick={onClose}>Cancelar</button><button className="btn-primary" disabled={busy || !selected.length} onClick={() => void create()}>{isGroup ? 'Crear grupo' : 'Abrir chat'}</button></>}>
      <label className="search-field"><Icon name="search" size={18} /><input autoFocus aria-label="Buscar persona" placeholder="Buscar persona por nombre o usuario…" value={filter} onChange={(e) => setFilter(e.target.value)} /></label>
      {selected.length > 0 && <div className="chips mt-3">{selected.map((id) => { const u = contacts.find((c) => c.id === id); return u && <button key={id} aria-pressed onClick={() => toggle(id)} aria-label={`Quitar a ${displayName(u)}`}>{displayName(u)}<Icon name="close" size={14} /></button>; })}</div>}
      <ul className="scroll-list mt-3">
        {isPending && <li><ListSkeleton rows={3} /></li>}
        {!isPending && !visible.length && <li className="hint p-3">{contacts.length ? 'Nadie coincide con esa búsqueda.' : 'Aquí aparecerán tus amigos y las personas de tus comunidades.'}</li>}
        {visible.map((u) => (
          <li key={u.id}><label className="person-row person-pick"><input type="checkbox" checked={selected.includes(u.id)} disabled={!selected.includes(u.id) && selected.length >= MAX_RECIPIENTS} onChange={() => toggle(u.id)} /><Avatar user={u} size={32} /><span className="min-w-0 flex-1 truncate">{displayName(u)}</span><small>@{u.username}</small></label></li>
        ))}
      </ul>
      {isGroup && <label className="field mt-3"><span>Nombre del grupo (opcional)</span><input className="input" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} /></label>}
      {error && <FieldError>{error}</FieldError>}
    </Modal>
  );
}
