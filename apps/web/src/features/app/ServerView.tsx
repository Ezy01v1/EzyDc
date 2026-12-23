import { hasPermission, type MemberDto, type Page, Permission, type ServerDetail } from '@ezydc/shared';
import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useMemo, useState, useCallback } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { api, ApiError } from '../../lib/api';
import { qk } from '../../lib/queryClient';
import { useLive } from '../../stores/live';
import { ChannelSidebar } from './ChannelSidebar';
import type { ChatContext } from './chat/chatContext';
import { ContextBanner } from './ContextBanner';
import { Icon } from '../../components/Icon';

// El chat (react-virtuoso + markdown) y la lista de miembros son chunks aparte.
const ChatView = lazy(() => import('./chat/ChatView'));
const MemberList = lazy(() => import('./MemberList'));
const ThreadPanel = lazy(() => import('./chat/ThreadPanel'));
const VoiceChannel = lazy(() => import('./VoiceChannel'));

export function ServerView({ serverId, channelId }: { serverId: string; channelId?: string }) {
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const linkedThread = search.get('thread') ?? undefined;
  const mobileSidebar = useLive((s) => s.mobileSidebar);
  const [threadPanel, setThreadPanel] = useState<{ parentId: string; messageId?: string } | null>(null);
  const openThread = useCallback((messageId?: string) => { if (channelId) setThreadPanel({ parentId: channelId, messageId }); }, [channelId]);
  const server = useQuery({
    queryKey: qk.server(serverId),
    queryFn: () => api<ServerDetail>(`/servers/${serverId}`),
  });
  // Misma consulta que la lista de miembros (caché compartida): alimenta el autocompletado de @menciones.
  const members = useQuery({
    queryKey: qk.members(serverId),
    queryFn: () => api<Page<MemberDto>>(`/servers/${serverId}/members?limit=1000`),
    staleTime: 60_000,
  });

  const channel = server.data?.channels.find((c) => c.id === channelId);
  const channelPerms = channel ? BigInt(server.data?.channelPermissions[channel.id] ?? '0') : 0n;

  // Estable entre renders: si cambiara en cada render, todos los mensajes (memo) se repintarían.
  const chatContext = useMemo<ChatContext>(
    () => ({
      serverId,
      roles: server.data?.roles ?? [],
      myRoleIds: server.data?.myRoleIds ?? [],
      people: members.data?.items.map((m) => m.user) ?? [],
      canMentionEveryone: hasPermission(channelPerms, Permission.MENTION_EVERYONE),
      canAttach: hasPermission(channelPerms, Permission.ATTACH_FILES),
      canReact: hasPermission(channelPerms, Permission.ADD_REACTIONS),
      canCreateThreads: hasPermission(channelPerms, Permission.CREATE_THREADS),
      openThread,
    }),
    [serverId, server.data?.roles, server.data?.myRoleIds, members.data, channelPerms, openThread],
  );
  const firstText = server.data?.channels
    .filter((c) => c.type === 'TEXT' || c.type === 'ANNOUNCEMENT')
    .sort((a, b) => a.position - b.position)[0];

  // Sin canal (o canal borrado/ya no visible) → primer canal de texto.
  useEffect(() => {
    if (server.data && (!channelId || !channel) && firstText) {
      navigate(`/channels/${serverId}/${firstText.id}`, { replace: true });
    }
  }, [server.data, channelId, channel, firstText, serverId, navigate]);

  if (server.error instanceof ApiError && server.error.status === 404) return <Navigate to="/channels" replace />;
  if (!server.data) return <div className="flex-1 bg-surface-1" />;

  const perms = channel ? BigInt(server.data.channelPermissions[channel.id] ?? '0') : 0n;
  const isText = channel && (channel.type === 'TEXT' || channel.type === 'ANNOUNCEMENT');

  return (
    <div className={`workspace-view ${mobileSidebar ? 'sidebar-open' : ''}`}>
      <ChannelSidebar server={server.data} activeChannelId={channelId} className={mobileSidebar ? 'flex' : 'hidden md:flex'} />
      <ContextBanner title={server.data.name} eyebrow="TU COMUNIDAD" subtitle={channel?.name ? `# ${channel.name}` : 'Un espacio para conectar'} about={channel?.topic || 'Comparte ideas, encuentra a tu gente y sigue la conversación.'} detail={channel?.archived ? 'Hilo archivado' : undefined} />
      <div className="conversation-stage">
      <Suspense fallback={<div className="flex-1" />}>
        {channel && isText ? (
          <ChatView
            key={channel.id}
            channel={channel}
            title={channel.name ?? ''}
            icon={channel.type === 'ANNOUNCEMENT' ? '📢' : '#'}
            canSend={hasPermission(perms, Permission.SEND_MESSAGES)}
            canManageMessages={hasPermission(perms, Permission.MANAGE_MESSAGES)}
            context={chatContext}
            headerActions={<button className="btn-ghost chat-header-action" aria-label="Hilos" onClick={() => openThread()}><Icon name="thread" size={17} /><span>Hilos</span></button>}
          />
        ) : channel?.type === 'VOICE' ? (
          <VoiceChannel key={channel.id} id={channel.id} name={channel.name ?? 'Voz'} canConnect={hasPermission(perms, Permission.CONNECT)}
            names={new Map(chatContext.people.map((person) => [person.id, person.displayName ?? person.username]))} />
        ) : (
          <div className="grid flex-1 place-items-center p-6 text-center text-fg-muted">
            Selecciona un canal para empezar.
          </div>
        )}
        {channelId && (linkedThread || (threadPanel && threadPanel.parentId === channelId)) ? <ThreadPanel key={`${channelId}:${linkedThread ?? threadPanel?.messageId ?? ''}`} parentId={channelId} messageId={threadPanel?.parentId === channelId ? threadPanel.messageId : undefined} initialThreadId={linkedThread} context={chatContext} onClose={() => { setThreadPanel(null); setSearch({}, { replace: true }); }} /> : <MemberList serverId={serverId} />}
      </Suspense>
      </div>
    </div>
  );
}
