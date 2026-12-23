import type { ServerListItem, UserPublic } from '@ezydc/shared';
import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useState } from 'react';
import { useParams } from 'react-router';
import { api } from '../../lib/api';
import { usePublicConfig } from '../../lib/emoji';
import { qk } from '../../lib/queryClient';
import { ServerRail } from './ServerRail';
import { ServerView } from './ServerView';
import { DmView } from './dms/DmView';
import { useRealtime } from './useRealtime';
import { useUnreadTitle } from './useUnreadTitle';
import { AppHeader } from './AppHeader';

const VoiceChannel = lazy(() => import('./VoiceChannel'));

export interface VoiceDestination { id: string; name: string; href: string; names: ReadonlyMap<string, UserPublic>; preview?: boolean }

export default function AppLayout() {
  const { serverId, channelId } = useParams();
  const [voice, setVoice] = useState<VoiceDestination | null>(null);
  useRealtime();
  usePublicConfig(); // base del CDN para pintar emojis personalizados
  const servers = useQuery({ queryKey: qk.servers, queryFn: () => api<ServerListItem[]>('/servers') });
  useUnreadTitle(servers.data);

  return (
    <div className={voice ? 'app-shell app-shell-with-voice' : 'app-shell'}>
      <ServerRail servers={servers.data ?? []} activeId={serverId} />
      <AppHeader servers={servers.data ?? []} />
      <div className="app-workspace">
      {serverId && serverId !== '@me' ? (
        <ServerView key={serverId} serverId={serverId} channelId={channelId} activeVoiceId={voice?.id} onJoinVoice={setVoice} />
      ) : (
        <DmView channelId={channelId} />
      )}
      </div>
      {voice && <Suspense fallback={<p className="voice-dock">Cargando llamada…</p>}>
        <VoiceChannel key={voice.id} {...voice} compact={channelId !== voice.id} onLeave={() => setVoice(null)} />
      </Suspense>}
    </div>
  );
}
