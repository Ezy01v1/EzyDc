import type { DmChannelDto, UserPublic } from '@ezydc/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Avatar } from '../../../components/Avatar';
import { api } from '../../../lib/api';
import { displayName } from '../../../lib/format';
import { qk } from '../../../lib/queryClient';
import { isMuted, isUnread, mentionCount, useReadIndex } from '../../../lib/unread';
import { useAuth } from '../../../stores/auth';
import { useLive } from '../../../stores/live';
import type { ChatContext } from '../chat/chatContext';
import { UserPanel } from '../UserPanel';
import { NewDmModal } from './NewDmModal';
import { FriendsPanel } from './FriendsPanel';
import { GroupSettings } from './GroupSettings';
import { ContextBanner } from '../ContextBanner';
import { SpaceOverview } from '../SpaceOverview';
import { Icon } from '../../../components/Icon';
import { Modal } from '../../../components/Modal';

const ChatView = lazy(() => import('../chat/ChatView'));

export const dmTitle = (d: DmChannelDto) => d.name ?? (d.recipients.map((r) => displayName(r)).join(', ') || 'Grupo vacío');

export function DmView({ channelId }: { channelId?: string }) {
  const me = useAuth((s) => s.user);
  const mobileSidebar = useLive((s) => s.mobileSidebar);
  const { data: dms, isPending } = useQuery({ queryKey: qk.dms, queryFn: () => api<DmChannelDto[]>('/users/me/channels') });
  const dm = dms?.find((d) => d.id === channelId);
  const [editing, setEditing] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const other = dm?.type === 'DM' ? dm.recipients[0] : undefined;
  const presence = useLive((s) => other ? s.presence[other.id] : undefined);
  const profile = useQuery({ queryKey: ['profile', other?.id], queryFn: () => api<UserPublic & { bio: string | null; customStatus: string | null; bannerUrl: string | null }>(`/users/${other!.id}`), enabled: !!other, staleTime: 60_000 });

  const context = useMemo<ChatContext>(
    () => ({
      serverId: null,
      roles: [],
      myRoleIds: [],
      people: [...(dm?.recipients ?? []), ...(me ? [me] : [])],
      canMentionEveryone: false,
      canAttach: true,
      canReact: true,
    }),
    [dm?.recipients, me],
  );

  return (
    <div className={`workspace-view ${mobileSidebar ? 'sidebar-open' : ''}`}>
      <DmSidebar dms={dms ?? []} activeId={channelId} className={mobileSidebar ? 'flex' : 'hidden md:flex'} />
      <ContextBanner title={dm ? dmTitle(dm) : 'Tu gente. Tu espacio.'} eyebrow={dm ? (dm.type === 'GROUP_DM' ? 'GRUPO PRIVADO' : 'EN CONVERSACIÓN CON') : 'AMIGOS Y CONEXIONES'} subtitle={other ? `@${other.username}` : dm ? `${dm.recipients.length + 1} personas` : 'Una buena conversación empieza aquí'} user={profile.data ?? other} bannerUrl={profile.data?.bannerUrl} presence={presence} about={profile.data?.bio ?? (dm?.type === 'GROUP_DM' ? 'Un espacio para compartir con tu grupo.' : undefined)} detail={profile.data?.customStatus} action={other ? <button className="banner-profile-button" onClick={() => setProfileOpen(true)}>Ver perfil <span aria-hidden="true">↗</span></button> : undefined} />
      <div className="conversation-stage">
      {dm ? (
        <Suspense fallback={<div className="flex-1" />}>
          <ChatView
            key={dm.id}
            channel={dm}
            title={dmTitle(dm)}
            icon={dm.type === 'GROUP_DM' ? '👥' : '@'}
            canSend
            canManageMessages={false}
            context={context}
            headerActions={dm.type === 'GROUP_DM' ? <button className="btn-ghost" onClick={() => setEditing(true)}>Editar grupo</button> : <button className="btn-ghost chat-header-action" aria-label="Ver perfil" onClick={() => setProfileOpen(true)}><Icon name="users" size={17} /><span>Perfil</span></button>}
          />
        </Suspense>
      ) : (
        !channelId ? <main className="friends-stage min-w-0 flex-1 overflow-y-auto">
          <FriendsPanel />
        </main> : <main className="grid flex-1 place-items-center p-6 text-center">
          <div>
            <h1 className="text-2xl font-bold">{channelId && !isPending ? 'Conversación no encontrada' : 'Mensajes directos'}</h1>
            <p className="mt-2 text-fg-muted">Abre una conversación a la izquierda, o pulsa sobre alguien en la lista de miembros.</p>
          </div>
        </main>
      )}
      </div>
      {editing && dm?.type === 'GROUP_DM' && <GroupSettings dm={dm} onClose={() => setEditing(false)} />}
      {profileOpen && other && <Modal title={displayName(profile.data ?? other)} onClose={() => setProfileOpen(false)}><div className="profile-dialog">{profile.data?.bannerUrl && <img className="profile-dialog-cover" src={profile.data.bannerUrl} alt="Banner del perfil" />}<Avatar user={profile.data ?? other} size={72} presence={presence} /><p className="text-sm text-fg-muted">@{other.username}</p>{profile.data?.customStatus && <p>{profile.data.customStatus}</p>}{profile.data?.bio && <p className="whitespace-pre-wrap">{profile.data.bio}</p>}</div><button className="btn-ghost mt-5" onClick={() => setProfileOpen(false)}>Cerrar</button></Modal>}
    </div>
  );
}

function DmSidebar({ dms, activeId, className }: { dms: DmChannelDto[]; activeId?: string; className: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const idx = useReadIndex();
  const presence = useLive((s) => s.presence);
  const [creating, setCreating] = useState(false);
  const [filter, setFilter] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const unread = (d: DmChannelDto) => !isMuted(idx, d.id) && isUnread(idx, d.id, d.lastMessageId);
  const visible = dms.filter((d) => dmTitle(d).toLocaleLowerCase().includes(filter.toLocaleLowerCase()) && (!unreadOnly || unread(d)));

  async function close(e: React.MouseEvent, d: DmChannelDto) {
    e.preventDefault();
    if (d.type === 'GROUP_DM' && !window.confirm(`¿Salir del grupo "${dmTitle(d)}"?`)) return;
    await api(`/channels/${d.id}/recipients/@me`, { method: 'DELETE' });
    qc.setQueryData<DmChannelDto[]>(qk.dms, (l) => l?.filter((x) => x.id !== d.id));
    if (d.id === activeId) navigate('/channels/@me', { replace: true });
  }

  return (
    <aside className={`${className} workspace-sidebar`}>
      <SpaceOverview subtitle={`${dms.length} ${dms.length === 1 ? 'conversación' : 'conversaciones'}`} />
      <div className="sidebar-body">
      <div className="flex h-12 items-center justify-between border-b border-surface-0 px-4">
        <span className="text-sm font-semibold">Conversaciones</span>
        <button className="text-xl text-fg-muted hover:text-fg" title="Nuevo mensaje o grupo" aria-label="Nuevo mensaje o grupo" onClick={() => setCreating(true)}>
          <Icon name="plus" size={18} />
        </button>
      </div>
      <label className="sidebar-search"><Icon name="search" size={15} /><input aria-label="Buscar conversaciones" placeholder="Encuentra a tu gente" value={filter} onChange={(e) => setFilter(e.target.value)} /></label>
      <div className="conversation-filters"><button aria-pressed={!unreadOnly} onClick={() => setUnreadOnly(false)}>Todos <span>{dms.length}</span></button><button aria-pressed={unreadOnly} onClick={() => setUnreadOnly(true)}>No leídos <span>{dms.filter(unread).length}</span></button></div>
      <nav className="flex-1 overflow-y-auto px-2 py-2" aria-label="Conversaciones">
        <Link to="/channels/@me" onClick={() => useLive.getState().set({ mobileSidebar: false })} className="friends-nav-link"><Icon name="users" size={18} />Amigos</Link>
        {dms.length === 0 && <p className="px-2 py-4 text-sm text-fg-subtle">Aún no tienes conversaciones.</p>}
        {dms.length > 0 && visible.length === 0 && <p className="px-2 py-4 text-sm text-fg-muted">No hay conversaciones que coincidan.</p>}
        {visible.map((d) => {
          const active = d.id === activeId;
          const unread = !active && !isMuted(idx, d.id) && isUnread(idx, d.id, d.lastMessageId);
          const mentions = active ? 0 : mentionCount(idx, d.id);
          const other = d.recipients[0] ?? null;
          return (
            <div key={d.id} className="dm-row" data-active={active || undefined}>
            <Link
              to={`/channels/@me/${d.id}`}
              onClick={() => useLive.getState().set({ mobileSidebar: false })}
              className={`dm-link group flex items-center gap-3 rounded px-2 py-1.5 ${
                active ? 'bg-surface-3 text-fg' : unread ? 'text-fg hover:bg-surface-3/60' : 'text-fg-subtle hover:bg-surface-3/60 hover:text-fg-muted'
              }`}
            >
              {d.type === 'GROUP_DM' ? (
                <div className="group-dm-avatar"><Icon name="users" size={19} /></div>
              ) : (
                <Avatar user={other} size={32} presence={other ? (presence[other.id] ?? undefined) : undefined} />
              )}
              <div className="min-w-0 flex-1 leading-tight">
                <div className={`truncate text-sm ${unread ? 'font-semibold' : ''}`}>{dmTitle(d)}</div>
                <div className="mt-1 truncate text-xs text-fg-subtle">{d.type === 'GROUP_DM' ? `${d.recipients.length + 1} miembros` : other ? `@${other.username}` : 'Conversación privada'}</div>
              </div>
              {mentions > 0 && (
                <span className="grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-[0.65rem] font-bold text-white">
                  {mentions > 99 ? '99+' : mentions}
                </span>
              )}
            </Link>
              <button
                onClick={(e) => void close(e, d)}
                title={d.type === 'GROUP_DM' ? 'Salir del grupo' : 'Cerrar conversación'}
                aria-label={d.type === 'GROUP_DM' ? 'Salir del grupo' : 'Cerrar conversación'}
                className="dm-close text-fg-subtle hover:text-fg"
              >
                ✕
              </button>
            </div>
          );
        })}
      </nav>
      <UserPanel />
      </div>
      {creating && <NewDmModal onClose={() => setCreating(false)} />}
    </aside>
  );
}
