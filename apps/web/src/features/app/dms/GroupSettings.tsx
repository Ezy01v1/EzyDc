import type { DmChannelDto, UserPublic } from '@ezydc/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Avatar } from '../../../components/Avatar';
import { Modal } from '../../../components/Modal';
import { api } from '../../../lib/api';
import { displayName } from '../../../lib/format';
import { qk } from '../../../lib/queryClient';
import { useAuth } from '../../../stores/auth';
import { errorText } from '../../../stores/ui';
import { FieldError } from '../modals/AddServerModal';

export function GroupSettings({ dm, onClose }: { dm: DmChannelDto; onClose: () => void }) {
  const qc = useQueryClient();
  const me = useAuth((s) => s.user);
  const [name, setName] = useState(dm.name ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { data = [] } = useQuery({ queryKey: ['contacts'], queryFn: () => api<UserPublic[]>('/users/me/contacts') });
  const people = [...(me ? [me as UserPublic] : []), ...dm.recipients];
  const candidates = data.filter((u) => !dm.recipients.some((r) => r.id === u.id));

  async function run(fn: () => Promise<unknown>, close = false) {
    setBusy(true);
    setError('');
    try { await fn(); await qc.invalidateQueries({ queryKey: qk.dms }); if (close) onClose(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }
  const row = (u: UserPublic, action: React.ReactNode) => <li key={u.id} className="person-row"><Avatar user={u} size={32} /><span className="min-w-0 flex-1 truncate">{displayName(u)}{u.id === me?.id && ' (Tú)'}</span>{action}</li>;
  return (
    <Modal title="Editar grupo" onClose={onClose} footer={<><button className="btn-secondary" onClick={onClose}>Cancelar</button><button form="editar-grupo" className="btn-primary" disabled={busy || !name.trim()}>Guardar</button></>}>
      <form id="editar-grupo" onSubmit={(e) => { e.preventDefault(); void run(() => api(`/channels/${dm.id}/group`, { method: 'PATCH', body: { name: name.trim() } }), true); }}>
        <label className="field"><span>Nombre del grupo</span><input value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} className="input" /></label>
      </form>
      <h3 className="mt-5 mb-2">Personas ({people.length} de 10)</h3>
      <ul className="scroll-list">{people.map((u) => row(u, u.id === dm.ownerId ? <span className="tag">Creó el grupo</span> : null))}</ul>
      {candidates.length > 0 && <><h3 className="mt-5 mb-2">Añadir</h3><ul className="scroll-list">{candidates.map((u) => row(u, <button className="btn-secondary btn-sm" disabled={busy || people.length >= 10} onClick={() => void run(() => api(`/channels/${dm.id}/recipients/${u.id}`, { method: 'PUT' }))}>Añadir</button>))}</ul></>}
      {error && <FieldError>{error}</FieldError>}
    </Modal>
  );
}
