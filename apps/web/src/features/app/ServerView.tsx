import { hasPermission, Permission } from '@ezydc/shared';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { Icon } from '../../components/Icon';
import { Menu, MenuItem } from '../../components/Menu';
import { EmptyState, ErrorState, ListSkeleton } from '../../components/States';
import { ApiError } from '../../lib/api';
import { rememberChannel, rememberServer } from '../../lib/lastServer';
import { isMuted, toggleMute, useReadIndex } from '../../lib/unread';
import { useMediaQuery } from '../../lib/useMediaQuery';
import { useServerChat } from '../../lib/useServerChat';
import { ChannelSidebar } from './community/ChannelSidebar';
import { CommunityHome } from './community/CommunityHome';
import { VoiceLobby } from './call/VoiceLobby';

// El chat (react-virtuoso + markdown) y la lista de miembros son chunks aparte.
const ChatView = lazy(() => import('./chat/ChatView'));
const MemberList = lazy(() => import('./MemberList'));
const ChannelSettings = lazy(() => import('./settings/ChannelSettings'));
const ThreadPanel = lazy(() => import('./chat/ThreadPanel'));

export function ServerView({ serverId, channelId }: { serverId: string; channelId?: string }) {
  const [search, setSearch] = useSearchParams();
  const linkedThread = search.get('thread') ?? undefined;
  const [threads, setThreads] = useState<{ parentId: string; messageId?: string } | null>(null);
  const [members, setMembers] = useState(true);
  const wide = useMediaQuery('(min-width: 1280px)');
  const [drawer, setDrawer] = useState(false);
  const [editing, setEditing] = useState(false);
  const idx = useReadIndex();
  const openThread = useCallback((messageId?: string) => { if (channelId) setThreads({ parentId: channelId, messageId }); }, [channelId]);
  const { server, perms, context } = useServerChat(serverId, channelId, openThread);

  useEffect(() => { if (server.data) rememberServer(server.data.id); }, [server.data]);
  const opened = channelId ? server.data?.channels.find((c) => c.id === channelId)?.type : undefined;
  useEffect(() => {
    if (!server.data || !channelId) return;
    if (opened === 'TEXT' || opened === 'ANNOUNCEMENT') rememberChannel(serverId, channelId);
    else if (!opened) rememberChannel(serverId, null); // borrado o sin permiso
  }, [server.data, serverId, channelId, opened]);
  useEffect(() => setDrawer(false), [channelId]);

  if (server.error instanceof ApiError && server.error.status === 404) return <Navigate to="/comunidades" replace />;
  if (server.error && !server.data) return <main className="page"><ErrorState title="No se pudo abrir la comunidad" error={server.error} onRetry={() => void server.refetch()} /></main>;
  if (!server.data) return <main className="page"><ListSkeleton label="Cargando comunidad" /></main>;
  if (!channelId) return <CommunityHome server={server.data} />;

  const channel = server.data.channels.find((c) => c.id === channelId);
  if (!channel || channel.type === 'CATEGORY') {
    return (
      <main className="page">
        <EmptyState icon="lock" title="No puedes ver este canal" action={<Link className="btn-primary" to={`/channels/${serverId}`}>Ir a {server.data.name}</Link>}>Puede que se haya eliminado o que necesites permiso.</EmptyState>
      </main>
    );
  }
  if (channel.type === 'VOICE') return <VoiceLobby server={server.data} channel={channel} />;

  const threadOpen = !!linkedThread || threads?.parentId === channelId;
  const closeThreads = () => { setThreads(null); setSearch({}, { replace: true }); };
  const muted = isMuted(idx, channel.id);
  const canManage = hasPermission(perms, Permission.MANAGE_CHANNELS) || hasPermission(perms, Permission.MANAGE_ROLES);
  const showMembers = wide ? members : drawer;
  return (
    <div className="chat-layout" data-thread={threadOpen || undefined}>
      <ChannelSidebar server={server.data} activeChannelId={channelId} />
      <Suspense fallback={<div className="chat-panel"><ListSkeleton label="Cargando mensajes" /></div>}>
        <ChatView
          key={channel.id}
          channel={channel}
          title={channel.name ?? ''}
          backTo={`/channels/${serverId}`}
          canSend={hasPermission(perms, Permission.SEND_MESSAGES)}
          canManageMessages={hasPermission(perms, Permission.MANAGE_MESSAGES)}
          context={context}
          headerActions={
            <>
              <button className="btn-secondary btn-sm" aria-pressed={threadOpen} onClick={() => (threadOpen ? closeThreads() : openThread())}><Icon name="forum" size={18} /><span className="hide-sm">Hilos</span></button>
              <button className="icon-button" aria-label="Miembros" title="Miembros" aria-pressed={showMembers && !threadOpen} onClick={() => { if (threadOpen) closeThreads(); if (wide) setMembers(threadOpen || !members); else setDrawer(!drawer); }}><Icon name="group" /></button>
              <Menu label={`Opciones de #${channel.name}`}>
                <MenuItem icon={muted ? 'notifications' : 'notifications_off'} onClick={() => void toggleMute(channel.id, !muted)}>{muted ? 'Dejar de silenciar' : 'Silenciar canal'}</MenuItem>
                {canManage && <MenuItem icon="settings" onClick={() => setEditing(true)}>Ajustes del canal</MenuItem>}
              </Menu>
            </>
          }
        />
        {threadOpen ? (
          <ThreadPanel
            key={`${channelId}:${linkedThread ?? threads?.messageId ?? ''}`}
            parentId={channelId}
            parentName={channel.name ?? ''}
            messageId={threads?.parentId === channelId ? threads.messageId : undefined}
            initialThreadId={linkedThread}
            context={context}
            onClose={closeThreads}
          />
        ) : showMembers && <MemberList serverId={serverId} onClose={wide ? undefined : () => setDrawer(false)} />}
        {editing && <ChannelSettings server={server.data} channel={channel} onClose={() => setEditing(false)} />}
      </Suspense>
    </div>
  );
}
