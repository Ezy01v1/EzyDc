import type { DmChannelDto, ServerDetail, ServerListItem } from '@ezydc/shared';
import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useEffect } from 'react';
import { useParams } from 'react-router';
import { Overlays } from '../../components/Overlays';
import { ListSkeleton } from '../../components/States';
import { api } from '../../lib/api';
import { usePublicConfig } from '../../lib/emoji';
import { qk } from '../../lib/queryClient';
import { useCallStore } from '../../stores/call';
import { useLive } from '../../stores/live';
import { useUi } from '../../stores/ui';
import { DirectCalls } from './call/DirectCall';
import { DmView } from './dms/DmView';
import { OfflineBanner, TabBar, TopBar } from './Navigation';
import { InboxPage } from './pages/InboxPage';
import { ServerView } from './ServerView';
import { useRealtime } from './useRealtime';
import { useUnreadTitle } from './useUnreadTitle';

const CallSession = lazy(() => import('./call/CallSession'));
const UserSettings = lazy(() => import('./settings/UserSettings'));
const CommunitiesPage = lazy(() => import('./pages/CommunitiesPage'));
const RoomsPage = lazy(() => import('./pages/RoomsPage'));
const SearchPage = lazy(() => import('./pages/SearchPage'));
const FriendsPage = lazy(() => import('./pages/FriendsPage'));

export type AppPage = 'channels' | 'communities' | 'rooms' | 'search' | 'friends';

export default function AppLayout({ page }: { page: AppPage }) {
  const { serverId, channelId } = useParams();
  const call = useCallStore((s) => s.active);
  const settings = useUi((s) => s.settings);
  useRealtime();
  usePublicConfig(); // base del CDN para pintar emojis personalizados
  const servers = useQuery({ queryKey: qk.servers, queryFn: () => api<ServerListItem[]>('/servers') });
  useUnreadTitle(servers.data);

  // Presencia de tus conversaciones al arrancar; después la mantiene el socket.
  const { data: dms } = useQuery({ queryKey: qk.dms, queryFn: () => api<DmChannelDto[]>('/users/me/channels') });
  useEffect(() => useLive.getState().seedPresence(Object.assign({}, ...(dms ?? []).map((d) => d.presence))), [dms]);

  const inServer = page === 'channels' && !!serverId && serverId !== '@me';
  // Misma caché que ServerView: aquí solo se mira el tipo del canal.
  const { data: detail } = useQuery({ queryKey: qk.server(serverId ?? ''), queryFn: () => api<ServerDetail>(`/servers/${serverId}`), enabled: inServer });
  const isVoiceRoom = inServer && detail?.channels.find((c) => c.id === channelId)?.type === 'VOICE';
  const inCallRoom = !!call && channelId === call.channelId;
  const immersive = page === 'channels' && !!channelId && !isVoiceRoom && !inCallRoom; // chat a pantalla completa en móvil

  return (
    <div className="app-shell" data-immersive={immersive || undefined} data-call={call ? (inCallRoom ? 'room' : 'bar') : undefined}>
      <TopBar servers={servers.data ?? []} inVoiceRoom={isVoiceRoom} />
      <OfflineBanner />
      <div className="workspace" inert={inCallRoom || undefined}>
        <Suspense fallback={<div className="page"><ListSkeleton /></div>}>
          {page === 'communities' ? <CommunitiesPage servers={servers} />
            : page === 'rooms' ? <RoomsPage />
            : page === 'search' ? <SearchPage servers={servers.data ?? []} />
            : page === 'friends' ? <FriendsPage />
            : inServer ? <ServerView key={serverId} serverId={serverId} channelId={channelId} />
            : channelId ? <DmView key={channelId} channelId={channelId} />
            : <InboxPage servers={servers.data ?? []} />}
        </Suspense>
      </div>
      {call && (
        <Suspense fallback={<div className="call-bar" role="status">Entrando en {call.name}…</div>}>
          <CallSession key={call.channelId} destination={call} compact={!inCallRoom} />
        </Suspense>
      )}
      <TabBar servers={servers.data ?? []} inVoiceRoom={isVoiceRoom} />
      {settings && <Suspense fallback={null}><UserSettings onClose={() => useUi.getState().set({ settings: null })} /></Suspense>}
      <DirectCalls />
      <Overlays />
    </div>
  );
}
