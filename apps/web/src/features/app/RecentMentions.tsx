import type { MessageDto } from '@ezydc/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Modal } from '../../components/Modal';
import { api } from '../../lib/api';
interface Result { items: { message: MessageDto; serverId: string | null; channelName: string | null; parentId: string | null }[]; next: string | null }
export default function RecentMentions({ onClose }: { onClose: () => void }) {
  const { data, error, isPending, hasNextPage, fetchNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ['recent-mentions'], initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api<Result>(`/users/me/mentions?limit=30${pageParam ? `&before=${pageParam}` : ''}`),
    getNextPageParam: (p) => p.next ?? undefined,
  });
  return <Modal title="Menciones recientes" onClose={onClose}>
    {isPending && <p>Cargando…</p>}{error && <p role="alert">{error.message}</p>}
    <ul className="max-h-96 space-y-2 overflow-y-auto">{data?.pages.flatMap((p) => p.items).map(({ message: m, serverId, channelName, parentId }) => <li key={m.id} className="rounded bg-surface-1 p-3">
      <Link to={`/channels/${serverId ?? '@me'}/${parentId ?? m.channelId}${parentId ? `?thread=${m.channelId}` : ''}`} onClick={onClose} className="text-accent">{channelName ? `#${channelName}` : 'Mensaje directo'} · {m.author?.displayName ?? m.author?.username ?? 'Usuario'}</Link>
      <p className="mt-1 break-words whitespace-pre-wrap text-sm">{m.content.slice(0, 500)}</p><time className="text-xs text-fg-subtle">{new Date(m.createdAt).toLocaleString()}</time>
    </li>)}</ul>
    {!isPending && !data?.pages.some((p) => p.items.length) && <p>No hay menciones visibles en esta página.</p>}
    {hasNextPage && <button className="btn-ghost" disabled={isFetchingNextPage} onClick={() => void fetchNextPage()}>Cargar más</button>}
    <button className="btn-ghost" onClick={onClose}>Cerrar</button>
  </Modal>;
}
