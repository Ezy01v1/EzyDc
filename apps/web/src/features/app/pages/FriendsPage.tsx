import type { RelationshipDto, UserPublic } from '@ezydc/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { useNavigate } from 'react-router';
import { Avatar, PRESENCE_LABEL } from '../../../components/Avatar';
import { Icon } from '../../../components/Icon';
import { Menu, MenuItem } from '../../../components/Menu';
import { EmptyState, ErrorState, ListSkeleton } from '../../../components/States';
import { api } from '../../../lib/api';
import { displayName } from '../../../lib/format';
import { qk } from '../../../lib/queryClient';
import { useLive } from '../../../stores/live';
import { confirmAction, errorText, toast } from '../../../stores/ui';
import { openDm } from '../dms/NewDmModal';

type Tab = 'online' | 'all' | 'pending' | 'blocked';
type Action = 'accept' | 'remove' | 'block';

export default function FriendsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const live = useLive((s) => s.presence);
  const [chosen, setTab] = useState<Tab | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const rel = useQuery({ queryKey: qk.relationships, queryFn: () => api<RelationshipDto[]>('/users/me/relationships'), refetchInterval: 15_000 });
  const data = rel.data ?? [];
  const presence = (r: RelationshipDto) => live[r.target.id] ?? r.presence ?? 'OFFLINE';
  const friends = data.filter((r) => r.type === 'FRIEND');
  const online = friends.filter((r) => presence(r) !== 'OFFLINE');
  // Sin nadie en línea, se abre en «Todos» en vez de en una lista vacía.
  const tab = chosen ?? (online.length ? 'online' : 'all');
  const pending = data.filter((r) => r.type.startsWith('PENDING'));
  const blocked = data.filter((r) => r.type === 'BLOCKED');
  const tabs: { id: Tab; label: string; n: number }[] = [
    { id: 'online', label: 'En línea', n: online.length },
    { id: 'all', label: 'Todos', n: friends.length },
    { id: 'pending', label: 'Pendientes', n: pending.length },
    { id: 'blocked', label: 'Bloqueados', n: blocked.length },
  ];

  async function run(fn: () => Promise<unknown>, done?: string) {
    setBusy(true);
    try {
      await fn();
      await Promise.all([qc.invalidateQueries({ queryKey: qk.relationships }), qc.invalidateQueries({ queryKey: ['contacts'] })]);
      if (done) toast(done);
      return true;
    } catch (e) {
      toast(errorText(e), 'error');
      return false;
    } finally { setBusy(false); }
  }
  const change = (u: UserPublic, action: Action, done?: string) => run(() => api(`/users/me/relationships/${u.id}`, { method: 'PUT', body: { action } }), done);

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const username = String(new FormData(form).get('username')).trim().replace(/^@/, '');
    setError('');
    setBusy(true);
    try {
      await api('/users/me/relationships', { method: 'POST', body: { username } });
      await qc.invalidateQueries({ queryKey: qk.relationships });
      form.reset();
      toast(`Solicitud enviada a @${username}`);
    } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  }
  const message = (u: UserPublic) => run(async () => {
    const dm = await openDm([u.id]);
    await qc.invalidateQueries({ queryKey: qk.dms });
    navigate(`/channels/@me/${dm.id}`);
  });
  const block = async (u: UserPublic) => {
    if (await confirmAction({ title: `Bloquear a ${displayName(u)}`, body: 'No podrá escribirte por mensaje directo. Puedes desbloquearlo cuando quieras.', action: 'Bloquear' })) void change(u, 'block', `Has bloqueado a ${displayName(u)}`);
  };
  const unfriend = async (u: UserPublic) => {
    if (await confirmAction({ title: 'Eliminar amistad', body: `${displayName(u)} dejará de estar entre tus amistades.`, action: 'Eliminar' })) void change(u, 'remove', 'Amistad eliminada');
  };

  const person = (r: RelationshipDto, detail: React.ReactNode, actions: React.ReactNode, showPresence = false) => (
    <li key={r.target.id} className="person-row">
      <Avatar user={r.target} size={40} presence={showPresence ? presence(r) : undefined} />
      <span className="min-w-0 flex-1"><strong className="block truncate">{displayName(r.target)}</strong><small className="block truncate">{detail}</small></span>
      {actions}
    </li>
  );
  const pendingRow = (r: RelationshipDto) =>
    r.type === 'PENDING_INCOMING'
      ? person(r, `Solicitud recibida · @${r.target.username}`, <span className="person-actions"><button className="btn-primary" disabled={busy} onClick={() => void change(r.target, 'accept', `Ahora tú y ${displayName(r.target)} sois amigos`)}>Aceptar</button><button className="btn-secondary" disabled={busy} onClick={() => void change(r.target, 'remove')}>Rechazar</button></span>)
      : person(r, `Solicitud enviada · @${r.target.username}`, <button className="btn-secondary" disabled={busy} onClick={() => void change(r.target, 'remove', 'Solicitud cancelada')}>Cancelar</button>);
  const shown = tab === 'online' ? online : friends;

  return (
    <main className="page page-narrow">
      <div className="page-head"><h1>Amigos</h1></div>
      <div className="chips" role="tablist" aria-label="Amigos">
        {tabs.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>{t.label}{t.n > 0 && <span className="chip-count">{t.n}</span>}</button>)}
      </div>
      <form className="card add-friend" onSubmit={(e) => void add(e)}>
        <h2>Añadir amigo</h2>
        <p className="hint">Usa su nombre de usuario exacto en ezyDC.</p>
        <div><label className="search-field"><Icon name="person_add" size={18} /><input name="username" required maxLength={33} autoComplete="off" autoCapitalize="none" aria-label="Nombre de usuario" aria-invalid={!!error} aria-describedby={error ? 'amigo-error' : undefined} placeholder="Nombre de usuario" onChange={() => setError('')} /></label><button className="btn-primary" disabled={busy}>Enviar solicitud</button></div>
        {error && <p id="amigo-error" className="field-error" role="alert"><Icon name="error" size={16} />{error}</p>}
      </form>
      {rel.isPending ? <ListSkeleton label="Cargando amigos" />
        : rel.error && !rel.data ? <ErrorState title="No se pudo cargar la lista" error={rel.error} onRetry={() => void rel.refetch()} />
        : (
          <>
            {pending.length > 0 && tab !== 'blocked' && <section><h2 className="section-title">Solicitudes pendientes</h2><ul className="card person-list">{pending.map(pendingRow)}</ul></section>}
            {tab === 'pending' && !pending.length && <EmptyState icon="person_add" title="Sin solicitudes pendientes" />}
            {tab === 'blocked' && (blocked.length
              ? <ul className="card person-list">{blocked.map((r) => person(r, `@${r.target.username}`, <button className="btn-secondary" disabled={busy} onClick={() => void change(r.target, 'remove', 'Desbloqueado')}>Desbloquear</button>))}</ul>
              : <EmptyState icon="block" title="No has bloqueado a nadie" />)}
            {(tab === 'online' || tab === 'all') && (shown.length
              ? <section><h2 className="section-title">{tab === 'online' ? 'En línea' : 'Todos'} — {shown.length}</h2><ul className="card person-list">{shown.map((r) => person(r, PRESENCE_LABEL[presence(r)], <><button className="btn-secondary" disabled={busy} onClick={() => void message(r.target)}><Icon name="chat_bubble" size={18} /><span className="hide-sm">Mensaje</span></button><Menu label={`Opciones de ${displayName(r.target)}`}><MenuItem icon="close" onClick={() => void unfriend(r.target)}>Eliminar amistad</MenuItem><MenuItem icon="block" danger onClick={() => void block(r.target)}>Bloquear</MenuItem></Menu></>, true))}</ul></section>
              : <EmptyState icon="group" title={tab === 'online' && friends.length ? 'Nadie en línea ahora' : 'Aún no tienes amigos aquí'}>{friends.length ? 'Mira en «Todos» para escribir a alguien igualmente.' : 'Envía una solicitud con su nombre de usuario.'}</EmptyState>)}
          </>
        )}
    </main>
  );
}
