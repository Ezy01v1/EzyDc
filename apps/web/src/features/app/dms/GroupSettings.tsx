import type { DmChannelDto, UserPublic } from '@ezydc/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Modal } from '../../../components/Modal';
import { api } from '../../../lib/api';
import { displayName } from '../../../lib/format';
import { qk } from '../../../lib/queryClient';
export function GroupSettings({ dm, onClose }: { dm: DmChannelDto; onClose: () => void }) {
  const qc = useQueryClient(); const [name, setName] = useState(dm.name ?? ''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const { data = [] } = useQuery({ queryKey: ['contacts'], queryFn: () => api<UserPublic[]>('/users/me/contacts') });
  async function save(id?: string) {
    setBusy(true); setError('');
    try {
      await api(id ? `/channels/${dm.id}/recipients/${id}` : `/channels/${dm.id}/group`, { method: id ? 'PUT' : 'PATCH', ...(id ? {} : { body: { name } }) });
      await qc.invalidateQueries({ queryKey: qk.dms });
      if (!id) onClose();
    } catch (e) { setError(e instanceof Error ? e.message : 'Error'); } finally { setBusy(false); }
  }
  return <Modal title="Editar grupo" onClose={onClose}>
    <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="mb-4 flex gap-2"><input aria-label="Nombre del grupo" value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} className="input" /><button disabled={busy} className="btn-primary">Guardar</button></form>
    <h3 className="font-semibold">Añadir personas ({dm.recipients.length + 1}/10)</h3>
    <ul className="max-h-64 overflow-y-auto">{data.filter((u) => !dm.recipients.some((r) => r.id === u.id)).map((u) => <li key={u.id} className="flex items-center justify-between py-1"><span>{displayName(u)}</span><button className="btn-ghost" disabled={busy || dm.recipients.length >= 9} onClick={() => void save(u.id)}>Añadir</button></li>)}</ul>
    {error && <p role="alert" className="text-danger">{error}</p>}<button className="btn-ghost mt-3" onClick={onClose}>Cerrar</button>
  </Modal>;
}
