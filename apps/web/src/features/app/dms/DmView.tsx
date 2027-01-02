import type { DmChannelDto, PresenceStatus, ServerListItem, UserPublic } from '@ezydc/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Avatar, PRESENCE_LABEL } from '../../../components/Avatar';
import { Icon } from '../../../components/Icon';
import { EmptyState, ListSkeleton } from '../../../components/States';
import { api } from '../../../lib/api';
import { displayName, listTime, plural, uuidTime } from '../../../lib/format';
import { qk } from '../../../lib/queryClient';
import { isMuted, isUnread, mentionCount, toggleMute, useReadIndex } from '../../../lib/unread';
import { useMediaQuery } from '../../../lib/useMediaQuery';
import { useLive } from '../../../stores/live';
import { confirmAction, errorText, toast } from '../../../stores/ui';
import { CallButton, CallStrip } from '../call/DirectCall';
import { GroupSettings } from './GroupSettings';
import { NewDmModal } from './NewDmModal';
import { useDmContext } from './useDmContext';

const ChatView = lazy(() => import('../chat/ChatView'));

export const dmTitle = (d: DmChannelDto) => d.name ?? (d.recipients.map((r) => displayName(r)).join(', ') || 'Grupo vacío');

export function DmView({ channelId }: { channelId: string }) {
  const { data: dms, isPending } = useQuery({ queryKey: qk.dms, queryFn: () => api<DmChannelDto[]>('/users/me/channels') });
  const dm = dms?.find((d) => d.id === channelId);
  const other = dm?.type === 'DM' ? dm.recipients[0] : undefined;
  const presence = useLive((s) => (other ? s.presence[other.id] : undefined));
  const wide = useMediaQuery('(min-width: 1180px)');
  const [panel, setPanel] = useState(true);
  const [drawer, setDrawer] = useState(false);
  const [editing, setEditing] = useState(false);
  const context = useDmContext(dm);
  const showPanel = wide ? panel : drawer;
  const togglePanel = () => (wide ? setPanel(!panel) : setDrawer(!drawer));

  return (
    <div className="chat-layout">
      <DmSidebar dms={dms ?? []} pending={isPending} activeId={channelId} />
      {dm ? (
        <Suspense fallback={<div className="chat-panel"><ListSkeleton label="Cargando mensajes" /></div>}>
          <ChatView
            key={dm.id}
            channel={dm}
            title={dmTitle(dm)}
            backTo="/channels/@me"
            leading={other ? <button className="avatar-button" aria-label={`Ver perfil de ${displayName(other)}`} onClick={togglePanel}><Avatar user={other} size={36} presence={presence} /></button> : <span className="glyph glyph-sm"><Icon name="group" size={18} /></span>}
            subtitle={other ? (presence ? <span className="presence-text" data-presence={presence}>{PRESENCE_LABEL[presence]}</span> : `@${other.username}`) : plural(dm.recipients.length + 1, 'persona', 'personas')}
            canSend
            canManageMessages={false}
            context={context}
            banner={other && <CallStrip channelId={dm.id} />}
            headerActions={
              <>
                {other && <CallButton channelId={dm.id} peer={other} />}
                {dm.type === 'GROUP_DM' && <button className="btn-secondary btn-sm" onClick={() => setEditing(true)}><Icon name="edit" size={16} /><span className="hide-sm">Editar grupo</span></button>}
                <button className="icon-button" aria-label={other ? 'Ver perfil' : 'Ver personas'} title={other ? 'Perfil' : 'Personas'} aria-pressed={showPanel} onClick={togglePanel}><Icon name={other ? 'person' : 'group'} /></button>
              </>
            }
          />
          {showPanel && (other
            ? <ProfilePanel user={other} dm={dm} presence={presence} onClose={wide ? undefined : () => setDrawer(false)} />
            : <GroupPanel dm={dm} onClose={wide ? undefined : () => setDrawer(false)} />)}
        </Suspense>
      ) : (
        <main className="chat-panel">
          {isPending ? <ListSkeleton label="Cargando conversación" /> : <EmptyState icon="chat_bubble" title="Conversación no encontrada" action={<Link className="btn-primary" to="/channels/@me">Volver al inicio</Link>}>Puede que la hayas cerrado o que ya no formes parte del grupo.</EmptyState>}
        </main>
      )}
      {editing && dm?.type === 'GROUP_DM' && <GroupSettings dm={dm} onClose={() => setEditing(false)} />}
    </div>
  );
}

function DmSidebar({ dms, pending, activeId }: { dms: DmChannelDto[]; pending: boolean; activeId: string }) {
  const idx = useReadIndex();
  const presence = useLive((s) => s.presence);
  const [creating, setCreating] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const unread = (d: DmChannelDto) => !isMuted(idx, d.id) && isUnread(idx, d.id, d.lastMessageId);
  const visible = dms.filter((d) => !unreadOnly || unread(d) || d.id === activeId);
  return (
    <aside className="side-panel" aria-label="Mensajes">
      <div className="side-head"><h2>Mensajes</h2><button className="icon-button" title="Nuevo mensaje" aria-label="Nuevo mensaje" onClick={() => setCreating(true)}><Icon name="edit_square" /></button></div>
      <div className="chips px-3" role="group" aria-label="Filtrar conversaciones"><button aria-pressed={!unreadOnly} onClick={() => setUnreadOnly(false)}>Todos</button><button aria-pressed={unreadOnly} onClick={() => setUnreadOnly(true)}>No leídos</button></div>
      <nav aria-label="Conversaciones">
        {pending && <ListSkeleton rows={4} />}
        {!pending && !visible.length && <p className="hint p-3">{unreadOnly ? 'Todo leído.' : 'Aún no tienes conversaciones.'}</p>}
        {visible.map((d) => {
          const other = d.recipients[0] ?? null;
          const mentions = d.id === activeId ? 0 : mentionCount(idx, d.id);
          return (
            <Link key={d.id} to={`/channels/@me/${d.id}`} className="dm-item" aria-current={d.id === activeId ? 'page' : undefined} data-unread={(d.id !== activeId && unread(d)) || undefined}>
              {d.type === 'GROUP_DM' ? <span className="glyph"><Icon name="group" /></span> : <Avatar user={other} size={36} presence={other ? presence[other.id] : undefined} />}
              <span className="min-w-0 flex-1"><strong className="block truncate">{dmTitle(d)}</strong><small className="block truncate">{d.type === 'GROUP_DM' ? plural(d.recipients.length + 1, 'persona', 'personas') : `@${other?.username ?? ''}`}</small></span>
              {mentions > 0 ? <span className="count">{mentions > 99 ? '99+' : mentions}</span> : d.lastMessageId && <time>{listTime(uuidTime(d.lastMessageId))}</time>}
            </Link>
          );
        })}
      </nav>
      {creating && <NewDmModal onClose={() => setCreating(false)} />}
    </aside>
  );
}

/** Cerrar la conversación (1:1) o salir del grupo. */
function useCloseDm(dm: DmChannelDto) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  return async () => {
    if (dm.type === 'GROUP_DM' && !(await confirmAction({ title: 'Salir del grupo', body: `Dejarás de recibir los mensajes de «${dmTitle(dm)}».`, action: 'Salir' }))) return;
    try {
      await api(`/channels/${dm.id}/recipients/@me`, { method: 'DELETE' });
      navigate('/channels/@me', { replace: true });
      qc.setQueryData<DmChannelDto[]>(qk.dms, (l) => l?.filter((x) => x.id !== dm.id));
      void qc.invalidateQueries({ queryKey: qk.inbox });
    } catch (e) { toast(errorText(e), 'error'); }
  };
}

type Profile = UserPublic & { bio: string | null; customStatus: string | null; bannerUrl: string | null };

function PanelActions({ dm, children }: { dm: DmChannelDto; children?: React.ReactNode }) {
  const idx = useReadIndex();
  const muted = isMuted(idx, dm.id);
  const close = useCloseDm(dm);
  return (
    <div className="profile-actions">
      <button className="btn-secondary" onClick={() => void toggleMute(dm.id, !muted)}><Icon name={muted ? 'notifications' : 'notifications_off'} size={18} />{muted ? 'Dejar de silenciar' : 'Silenciar'}</button>
      <button className={dm.type === 'GROUP_DM' ? 'btn-outline-danger' : 'btn-secondary'} onClick={() => void close()}><Icon name={dm.type === 'GROUP_DM' ? 'logout' : 'close'} size={18} />{dm.type === 'GROUP_DM' ? 'Salir del grupo' : 'Cerrar conversación'}</button>
      {children}
    </div>
  );
}

function ProfilePanel({ user, dm, presence, onClose }: { user: UserPublic; dm: DmChannelDto; presence?: PresenceStatus; onClose?: () => void }) {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['profile', user.id], queryFn: () => api<Profile>(`/users/${user.id}`), staleTime: 60_000 });
  const { data: mutual = [] } = useQuery({ queryKey: ['mutual', user.id], queryFn: () => api<ServerListItem[]>(`/users/${user.id}/mutual-servers`), staleTime: 60_000 });
  async function block() {
    if (!(await confirmAction({ title: `Bloquear a ${displayName(user)}`, body: 'No podrá escribirte por mensaje directo. Puedes desbloquear desde Amigos.', action: 'Bloquear' }))) return;
    try {
      await api(`/users/me/relationships/${user.id}`, { method: 'PUT', body: { action: 'block' } });
      void qc.invalidateQueries({ queryKey: qk.relationships });
      toast(`Has bloqueado a ${displayName(user)}`);
    } catch (e) { toast(errorText(e), 'error'); }
  }
  return (
    <aside className="profile-panel" data-drawer={!!onClose || undefined} aria-label={`Perfil de ${displayName(user)}`}>
      {onClose && <div className="panel-bar"><h2>Perfil</h2><button className="icon-button" aria-label="Cerrar perfil" onClick={onClose}><Icon name="close" /></button></div>}
      <div className="profile-cover">{data?.bannerUrl && <img src={data.bannerUrl} alt="" />}</div>
      <div className="profile-body">
        <Avatar user={data ?? user} size={76} presence={presence} />
        <h2>{displayName(data ?? user)}</h2>
        <small>@{user.username}{presence && <> · <span className="presence-text" data-presence={presence}>{PRESENCE_LABEL[presence]}</span></>}</small>
        {data?.customStatus && <p className="card-inset">{data.customStatus}</p>}
        {data?.bio && <><h3 className="eyebrow">Sobre mí</h3><p className="whitespace-pre-wrap break-words">{data.bio}</p></>}
        {mutual.length > 0 && <><h3 className="eyebrow">Comunidades en común</h3>{mutual.map((s) => <Link key={s.id} className="nav-item" to={`/channels/${s.id}`}><Icon name="groups" size={18} className="text-accent" /><span className="truncate">{s.name}</span></Link>)}</>}
        <PanelActions dm={dm}><button className="btn-outline-danger" onClick={() => void block()}><Icon name="block" size={18} />Bloquear</button></PanelActions>
      </div>
    </aside>
  );
}

function GroupPanel({ dm, onClose }: { dm: DmChannelDto; onClose?: () => void }) {
  const presence = useLive((s) => s.presence);
  return (
    <aside className="profile-panel" data-drawer={!!onClose || undefined} aria-label="Personas del grupo">
      <div className="panel-bar"><h2>Personas</h2>{onClose && <button className="icon-button" aria-label="Cerrar" onClick={onClose}><Icon name="close" /></button>}</div>
      <div className="profile-body">
        <ul className="grid gap-1">{dm.recipients.map((u) => <li key={u.id} className="person-row"><Avatar user={u} size={32} presence={presence[u.id]} /><span className="min-w-0 truncate">{displayName(u)}</span></li>)}</ul>
        <PanelActions dm={dm} />
      </div>
    </aside>
  );
}
