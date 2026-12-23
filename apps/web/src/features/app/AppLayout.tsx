import type { ServerListItem } from '@ezydc/shared';
import { useQuery } from '@tanstack/react-query';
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

export default function AppLayout() {
  const { serverId, channelId } = useParams();
  useRealtime();
  usePublicConfig(); // base del CDN para pintar emojis personalizados
  const servers = useQuery({ queryKey: qk.servers, queryFn: () => api<ServerListItem[]>('/servers') });
  useUnreadTitle(servers.data);

  return (
    <div className="app-shell">
      <ServerRail servers={servers.data ?? []} activeId={serverId} />
      <AppHeader servers={servers.data ?? []} />
      <div className="app-workspace">
      {serverId && serverId !== '@me' ? (
        <ServerView key={serverId} serverId={serverId} channelId={channelId} />
      ) : (
        <DmView channelId={channelId} />
      )}
      </div>
    </div>
  );
}
