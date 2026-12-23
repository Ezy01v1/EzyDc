import { type ChannelDto, hasPermission, Permission, type ServerDetail, type VoiceOccupant } from '@ezydc/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type DragEvent, lazy, Suspense, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../../lib/api';
import { qk } from '../../lib/queryClient';
import { useAuth } from '../../stores/auth';
import { isMuted, isUnread as isUnread_, mentionCount, toggleMute, useReadIndex } from '../../lib/unread';
import { useLive } from '../../stores/live';
import { CreateChannelModal } from './modals/CreateChannelModal';
import { InviteModal } from './modals/InviteModal';
import { UserPanel } from './UserPanel';
import { ServerNotifications } from './ServerNotifications';
import { SpaceOverview } from './SpaceOverview';
import { Icon } from '../../components/Icon';
import { Avatar } from '../../components/Avatar';
import { displayName } from '../../lib/format';

// Pantallas de ajustes: chunks aparte, solo se descargan si se abren.
const ServerSettings = lazy(() => import('./settings/ServerSettings'));
const ChannelSettings = lazy(() => import('./settings/ChannelSettings'));

interface Group {
  category: ChannelDto | null;
  channels: ChannelDto[];
}

function groupChannels(channels: ChannelDto[]): Group[] {
  const byPos = (a: ChannelDto, b: ChannelDto) => a.position - b.position;
  const cats = channels.filter((c) => c.type === 'CATEGORY').sort(byPos);
  const children = (parentId: string | null) =>
    channels.filter((c) => c.type !== 'CATEGORY' && c.parentId === parentId).sort(byPos);
  return [{ category: null, channels: children(null) }, ...cats.map((c) => ({ category: c, channels: children(c.id) }))];
}

export function ChannelSidebar({
  server,
  activeChannelId,
  className,
}: {
  server: ServerDetail;
  activeChannelId?: string;
  className: string;
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const me = useAuth((s) => s.user?.id);
  const idx = useReadIndex();
  const serverMuted = isMuted(idx, server.id);
  const [creatingIn, setCreatingIn] = useState<string | null | undefined>(undefined);
  const [inviting, setInviting] = useState(false);
  const [menu, setMenu] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [serverSettings, setServerSettings] = useState(false);
  const [channelSettings, setChannelSettings] = useState<ChannelDto | null>(null);

  const perms = BigInt(server.myPermissions);
  const canManage = hasPermission(perms, Permission.MANAGE_CHANNELS);
  const canInvite = hasPermission(perms, Permission.CREATE_INVITE);
  const canRoles = hasPermission(perms, Permission.MANAGE_ROLES);
  const canEmojis = hasPermission(perms, Permission.MANAGE_EMOJIS);
  const canEditChannel = (id: string) =>
    hasPermission(BigInt(server.channelPermissions[id] ?? '0'), Permission.MANAGE_CHANNELS) ||
    hasPermission(BigInt(server.channelPermissions[id] ?? '0'), Permission.MANAGE_ROLES);
  const isOwner = server.ownerId === me;
  const groups = useMemo(() => groupChannels(server.channels), [server.channels]);
  const { data: voiceOccupants } = useQuery({
    queryKey: ['voice-occupants', server.id],
    queryFn: () => api<Record<string, VoiceOccupant[]>>('/voice/servers/' + server.id + '/occupants'),
    enabled: server.channels.some((channel) => channel.type === 'VOICE'),
    refetchInterval: 10_000,
    retry: false,
  });

  /** Drag & drop: soltar un canal sobre otro lo coloca antes de él (incluso en otra categoría). */
  async function onDrop(e: DragEvent, target: ChannelDto) {
    e.preventDefault();
    const dragged = server.channels.find((c) => c.id === dragId);
    setDragId(null);
    if (!dragged || dragged.id === target.id || dragged.type === 'CATEGORY' || target.type === 'CATEGORY') return;

    const siblings = server.channels
      .filter((c) => c.type !== 'CATEGORY' && c.parentId === target.parentId && c.id !== dragged.id)
      .sort((a, b) => a.position - b.position);
    siblings.splice(siblings.indexOf(target), 0, { ...dragged, parentId: target.parentId });
    const positions = siblings.map((c, i) => ({ id: c.id, position: i, parentId: target.parentId }));

    // Optimista: la UI cambia al instante; si falla, se recarga del servidor.
    qc.setQueryData<ServerDetail>(qk.server(server.id), (d) =>
      d
        ? {
            ...d,
            channels: d.channels.map((c) => {
              const p = positions.find((x) => x.id === c.id);
              return p ? { ...c, position: p.position, parentId: p.parentId } : c;
            }),
          }
        : d,
    );
    try {
      await api(`/servers/${server.id}/channels/positions`, { method: 'PATCH', body: positions });
    } catch {
      void qc.invalidateQueries({ queryKey: qk.server(server.id) });
    }
  }

  async function leaveOrDelete() {
    setMenu(false);
    const msg = isOwner ? `¿Eliminar "${server.name}"? No se puede deshacer.` : `¿Abandonar "${server.name}"?`;
    if (!window.confirm(msg)) return;
    await api(isOwner ? `/servers/${server.id}` : `/servers/${server.id}/members/@me`, { method: 'DELETE' });
    await qc.invalidateQueries({ queryKey: qk.servers });
    navigate('/channels', { replace: true });
  }

  return (
    <aside className={`${className} workspace-sidebar`}>
      <SpaceOverview label="TU COMUNIDAD" title={server.name} subtitle={`${server.channels.filter((c) => c.type !== 'CATEGORY').length} canales para conectar`} />
      <div className="sidebar-body">
      <div className="relative">
        <button
          onClick={() => setMenu((m) => !m)}
          className="flex h-12 w-full items-center justify-between border-b border-surface-0 px-4 font-semibold hover:bg-surface-3/50"
        >
          <span className="truncate">{server.name}</span>
          <Icon name="chevron" size={16} />
        </button>
        {menu && (
          <div className="absolute inset-x-2 top-12 z-20 rounded-md bg-surface-0 p-1.5 text-sm shadow-xl">
            {canInvite && (
              <MenuItem onClick={() => (setMenu(false), setInviting(true))} className="text-accent">
                Invitar gente
              </MenuItem>
            )}
            {(canRoles || canEmojis) && <MenuItem onClick={() => (setMenu(false), setServerSettings(true))}>Ajustes del servidor</MenuItem>}
            {canManage && <MenuItem onClick={() => (setMenu(false), setCreatingIn(null))}>Crear canal</MenuItem>}
            <MenuItem onClick={() => (setMenu(false), void toggleMute(server.id, !serverMuted))}>
              {serverMuted ? 'Dejar de silenciar' : 'Silenciar servidor'}
            </MenuItem>
            <MenuItem onClick={leaveOrDelete} className="text-danger">
              {isOwner ? 'Eliminar servidor' : 'Abandonar servidor'}
            </MenuItem>
            <ServerNotifications serverId={server.id} />
          </div>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-2 py-3" aria-label="Canales">
        {groups.map((g) => (
          <div key={g.category?.id ?? 'root'} className="mb-4">
            {g.category && (
              <div className="group flex items-center justify-between px-1 pb-1 text-xs font-bold tracking-wide text-fg-subtle uppercase">
                <span className="truncate">{g.category.name}</span>
                {canManage && (
                  <button
                    title="Crear canal"
                    className="text-base opacity-0 group-hover:opacity-100 hover:text-fg"
                    onClick={() => setCreatingIn(g.category!.id)}
                  >
                    +
                  </button>
                )}
              </div>
            )}
            {g.channels.map((c) => {
              const active = c.id === activeChannelId;
              const muted = serverMuted || isMuted(idx, c.id);
              const isUnread = !active && !muted && isUnread_(idx, c.id, c.lastMessageId);
              const mentions = active ? 0 : mentionCount(idx, c.id);
              return (
                <div key={c.id}>
                <Link
                  to={`/channels/${server.id}/${c.id}`}
                  draggable={canManage}
                  onDragStart={() => setDragId(c.id)}
                  onDragOver={(e) => dragId && e.preventDefault()}
                  onDrop={(e) => void onDrop(e, c)}
                  onClick={() => useLive.getState().set({ mobileSidebar: false })}
                  className={`channel-link group/ch relative mb-0.5 flex items-center gap-1.5 rounded px-2 py-1.5 text-[0.95rem] ${
                    active
                      ? 'bg-surface-3 text-fg'
                      : isUnread
                        ? 'font-semibold text-fg hover:bg-surface-3/60'
                        : 'text-fg-subtle hover:bg-surface-3/60 hover:text-fg-muted'
                  } ${muted && !active ? 'opacity-50' : ''} ${dragId === c.id ? 'opacity-40' : ''}`}
                >
                  {isUnread && <span className="absolute -left-2 h-2 w-1 rounded-r bg-fg" />}
                  <span aria-hidden className="w-5 text-center text-fg-subtle">
                    <Icon name={c.type === 'VOICE' ? 'volume' : c.type === 'ANNOUNCEMENT' ? 'megaphone' : 'hash'} size={17} />
                  </span>
                  <span className="flex-1 truncate">{c.name}</span>
                  {mentions > 0 && (
                    <span className="grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-[0.65rem] font-bold text-white">
                      {mentions > 99 ? '99+' : mentions}
                    </span>
                  )}
                  {canEditChannel(c.id) && (
                    <button
                      title="Editar canal"
                      aria-label={`Editar ${c.name}`}
                      onClick={(e) => {
                        e.preventDefault();
                        setChannelSettings(c);
                      }}
                      className={`text-xs text-fg-subtle hover:text-fg ${active ? '' : 'invisible group-hover/ch:visible'}`}
                    >
                      <Icon name="settings" size={14} />
                    </button>
                  )}
                </Link>
                {c.type === 'VOICE' && (voiceOccupants?.[c.id]?.length ?? 0) > 0 && (
                  <ul className="mb-2 ml-6 space-y-1" aria-label={'En voz en ' + c.name}>
                    {voiceOccupants?.[c.id]?.map(({ user, micMuted, sharingScreen }) => (
                      <li key={user.id} className="flex items-center gap-2 py-1 text-xs">
                        <Avatar user={user} size={20} />
                        <span className="min-w-0 flex-1 truncate">{displayName(user)}</span>
                        {micMuted && <span title="Micrófono silenciado" aria-label="Micrófono silenciado"><Icon name="muted" size={14} /></span>}
                        {sharingScreen && <span className="text-accent" title="Compartiendo pantalla">En pantalla</span>}
                      </li>
                    ))}
                  </ul>
                )}
                </div>
              );
            })}
          </div>
        ))}
      </nav>

      <UserPanel />
      </div>
      {creatingIn !== undefined && (
        <CreateChannelModal serverId={server.id} parentId={creatingIn} onClose={() => setCreatingIn(undefined)} />
      )}
      {inviting && <InviteModal serverId={server.id} onClose={() => setInviting(false)} />}
      <Suspense fallback={null}>
        {serverSettings && <ServerSettings server={server} onClose={() => setServerSettings(false)} />}
        {channelSettings && (
          <ChannelSettings
            server={server}
            channel={server.channels.find((c) => c.id === channelSettings.id) ?? channelSettings}
            onClose={() => setChannelSettings(null)}
          />
        )}
      </Suspense>
    </aside>
  );
}

function MenuItem({ onClick, className = '', children }: { onClick: () => void; className?: string; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className={`block w-full rounded px-2 py-1.5 text-left hover:bg-accent hover:text-white ${className}`}>
      {children}
    </button>
  );
}
