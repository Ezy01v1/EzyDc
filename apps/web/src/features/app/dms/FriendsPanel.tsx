import type { UserPublic } from '@ezydc/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { api } from '../../../lib/api';
import { displayName } from '../../../lib/format';
import { qk } from '../../../lib/queryClient';
import { openDm } from './NewDmModal';

type Relationship = { type: 'FRIEND' | 'BLOCKED' | 'PENDING_INCOMING' | 'PENDING_OUTGOING'; target: UserPublic };
const labels = { FRIEND: 'Amigo', BLOCKED: 'Bloqueado', PENDING_INCOMING: 'Solicitud recibida', PENDING_OUTGOING: 'Solicitud enviada' };
export function FriendsPanel() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { data = [], error: loadError, isPending } = useQuery({ queryKey: ['relationships'], queryFn: () => api<Relationship[]>('/users/me/relationships'), refetchInterval: 15_000 });
  async function run(fn: () => Promise<unknown>) {
    setError(''); setBusy(true);
    try { await fn(); await Promise.all([qc.invalidateQueries({ queryKey: ['relationships'] }), qc.invalidateQueries({ queryKey: ['contacts'] })]); }
    catch (e) { setError(e instanceof Error ? e.message : 'Error'); }
    finally { setBusy(false); }
  }
  function request(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const username = String(new FormData(e.currentTarget).get('username'));
    void run(() => api('/users/me/relationships', { method: 'POST', body: { username } }));
  }
  const change = (id: string, action: string) => run(() => api(`/users/me/relationships/${id}`, { method: 'PUT', body: { action } }));
  return <section className="friends-content mx-auto w-full max-w-3xl p-6">
    <span className="eyebrow">CERCA, AUNQUE ESTEMOS LEJOS</span>
    <h1 className="mt-3 mb-4 text-2xl font-semibold">Amigos</h1>
    <form className="mb-4 flex flex-col gap-2 sm:flex-row" onSubmit={request}><input aria-label="Nombre de usuario" name="username" className="input min-w-0" required maxLength={32} placeholder="Nombre de usuario" /><button className="btn-primary shrink-0" disabled={busy}>Añadir amigo</button></form>
    {(error || loadError) && <p role="alert" className="text-danger">{error || loadError?.message}</p>}
    {isPending ? <p>Cargando…</p> : data.length === 0 ? <p className="text-fg-muted">Añade a alguien por su nombre de usuario.</p> : null}
    <ul className="space-y-2">{data.map((r) => <li key={r.target.id} className="rounded bg-surface-1 p-3">
      <div className="font-semibold">{displayName(r.target)} <span className="text-sm text-fg-muted">@{r.target.username} · {labels[r.type]}</span></div>
      <div className="mt-2 flex flex-wrap gap-2">
        {r.type === 'FRIEND' && <button className="btn-ghost" disabled={busy} onClick={() => void run(async () => { const dm = await openDm([r.target.id]); await qc.invalidateQueries({ queryKey: qk.dms }); navigate(`/channels/@me/${dm.id}`); })}>Mensaje</button>}
        {r.type === 'PENDING_INCOMING' && <button className="btn-primary" disabled={busy} onClick={() => void change(r.target.id, 'accept')}>Aceptar</button>}
        <button className="btn-ghost" disabled={busy} onClick={() => void change(r.target.id, 'remove')}>{r.type === 'BLOCKED' ? 'Desbloquear' : r.type === 'FRIEND' ? 'Eliminar amistad' : 'Cancelar / rechazar'}</button>
        {r.type !== 'BLOCKED' && <button className="btn-ghost text-danger" disabled={busy} onClick={() => void change(r.target.id, 'block')}>Bloquear</button>}
      </div>
    </li>)}</ul>
  </section>;
}
