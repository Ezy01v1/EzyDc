import { type DmChannelDto, hasPermission, Permission } from '@ezydc/shared';
import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense } from 'react';
import { ListSkeleton } from '../../../components/States';
import { api } from '../../../lib/api';
import { displayName } from '../../../lib/format';
import { qk } from '../../../lib/queryClient';
import { useServerChat } from '../../../lib/useServerChat';
import { useDmContext } from '../dms/useDmContext';

const ChatView = lazy(() => import('../chat/ChatView'));

/** Chat propio de una sala de voz; se lee también sin entrar en la llamada. */
export function RoomChat({ serverId, channelId }: { serverId: string; channelId: string }) {
  const { server, perms, context } = useServerChat(serverId, channelId);
  const channel = server.data?.channels.find((c) => c.id === channelId);
  if (!channel) return <ListSkeleton label="Cargando mensajes" />;
  return (
    <Suspense fallback={<ListSkeleton label="Cargando mensajes" />}>
      <ChatView channel={channel} title={channel.name ?? 'Voz'} canSend={hasPermission(perms, Permission.SEND_MESSAGES)} canManageMessages={hasPermission(perms, Permission.MANAGE_MESSAGES)} context={context} pane bare />
    </Suspense>
  );
}

/** El mismo chat del mensaje directo, dentro de la llamada. */
export function DmRoomChat({ channelId }: { channelId: string }) {
  const { data: dms } = useQuery({ queryKey: qk.dms, queryFn: () => api<DmChannelDto[]>('/users/me/channels') });
  const dm = dms?.find((d) => d.id === channelId);
  const context = useDmContext(dm);
  if (!dm) return <ListSkeleton label="Cargando mensajes" />;
  return (
    <Suspense fallback={<ListSkeleton label="Cargando mensajes" />}>
      <ChatView channel={dm} title={displayName(dm.recipients[0] ?? null)} canSend canManageMessages={false} context={context} pane bare />
    </Suspense>
  );
}
