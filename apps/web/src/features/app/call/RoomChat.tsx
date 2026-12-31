import { hasPermission, Permission } from '@ezydc/shared';
import { lazy, Suspense } from 'react';
import { ListSkeleton } from '../../../components/States';
import { useServerChat } from '../../../lib/useServerChat';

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
