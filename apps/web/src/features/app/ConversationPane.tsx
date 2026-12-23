import { type DmChannelDto, hasPermission, type InboxItem, Permission, type ThreadDto } from '@ezydc/shared';
import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense } from 'react';
import { Link } from 'react-router';
import { ErrorState, ListSkeleton } from '../../components/States';
import { api } from '../../lib/api';
import { qk } from '../../lib/queryClient';
import { useServerChat } from '../../lib/useServerChat';
import { useDmContext } from './dms/useDmContext';
import { itemPath, itemTitle } from './pages/InboxPage';

const ChatView = lazy(() => import('./chat/ChatView'));

/** Conversación de la bandeja, lista para leer y responder sin cambiar de pantalla. */
export function ConversationPane({ item }: { item: InboxItem }) {
  const action = <Link className="btn-secondary btn-sm" to={itemPath(item)}>{item.serverId ? 'Abrir canal' : 'Abrir chat'}</Link>;
  return (
    <Suspense fallback={<ListSkeleton />}>
      {!item.serverId ? <DmPane item={item} action={action} /> : item.type === 'THREAD' ? <ThreadPane item={item} action={action} /> : <ChannelPane item={item} action={action} />}
    </Suspense>
  );
}

function DmPane({ item, action }: { item: InboxItem; action: React.ReactNode }) {
  const { data: dms } = useQuery({ queryKey: qk.dms, queryFn: () => api<DmChannelDto[]>('/users/me/channels') });
  const dm = dms?.find((d) => d.id === item.channelId);
  const context = useDmContext(dm);
  if (!dm) return <ListSkeleton />;
  return <ChatView channel={dm} title={itemTitle(item)} canSend canManageMessages={false} context={context} headerActions={action} pane />;
}

function ChannelPane({ item, action }: { item: InboxItem; action: React.ReactNode }) {
  const { server, perms, context } = useServerChat(item.serverId, item.channelId);
  const channel = server.data?.channels.find((c) => c.id === item.channelId);
  if (server.error) return <ErrorState error={server.error} onRetry={() => void server.refetch()} />;
  if (!channel) return <ListSkeleton />;
  return <ChatView channel={channel} title={channel.name ?? ''} eyebrow={item.serverName ?? undefined} canSend={hasPermission(perms, Permission.SEND_MESSAGES)} canManageMessages={hasPermission(perms, Permission.MANAGE_MESSAGES)} context={context} headerActions={action} pane />;
}

function ThreadPane({ item, action }: { item: InboxItem; action: React.ReactNode }) {
  const { context } = useServerChat(item.serverId, item.parentId ?? undefined);
  const thread = useQuery({ queryKey: ['thread', item.channelId], queryFn: () => api<ThreadDto>(`/threads/${item.channelId}`) });
  if (thread.error) return <ErrorState error={thread.error} onRetry={() => void thread.refetch()} />;
  if (!thread.data) return <ListSkeleton />;
  const perms = BigInt(thread.data.permissions);
  return <ChatView channel={thread.data} title={thread.data.name ?? 'Hilo'} eyebrow={`#${item.parentName} · ${item.serverName}`} canSend={!thread.data.archived && hasPermission(perms, Permission.SEND_MESSAGES_IN_THREADS)} canManageMessages={hasPermission(perms, Permission.MANAGE_MESSAGES)} context={context} headerActions={action} pane />;
}
