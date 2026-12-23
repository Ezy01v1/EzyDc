import type { ReactionDto, UserPublic, Page } from '@ezydc/shared';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { Avatar } from '../../../components/Avatar';
import { Icon } from '../../../components/Icon';
import { Modal } from '../../../components/Modal';
import { ListSkeleton } from '../../../components/States';
import { displayName } from '../../../lib/format';
import { lazy, Suspense, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../../../lib/api';
import { applyReaction } from '../messageCache';
import type { PickedEmoji } from './EmojiPicker';

const EmojiPicker = lazy(() => import('./EmojiPicker'));

/** Alterna mi reacción: optimista, y se revierte si la API la rechaza. */
export async function toggleReaction(
  qc: ReturnType<typeof useQueryClient>,
  channelId: string,
  messageId: string,
  emoji: string,
  add: boolean,
  extra: { url?: string; name?: string } = {},
): Promise<void> {
  applyReaction(qc, channelId, messageId, emoji, add, true, extra);
  try {
    await api(`/channels/${channelId}/messages/${messageId}/reactions/${encodeURIComponent(emoji)}/@me`, { method: add ? 'PUT' : 'DELETE' });
  } catch {
    applyReaction(qc, channelId, messageId, emoji, !add, true, extra);
  }
}

export function ReactionBar({
  channelId,
  messageId,
  reactions,
  canReact,
  serverId,
}: {
  channelId: string;
  messageId: string;
  reactions: ReactionDto[];
  canReact: boolean;
  serverId: string | null;
}) {
  const qc = useQueryClient();
  const [viewing, setViewing] = useState<ReactionDto | null>(null);
  if (!reactions.length) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {reactions.map((r) => (
        <div key={r.emoji} className="flex items-center">
        <button
          key={r.emoji}
          type="button"
          aria-pressed={r.me}
          title={r.name ? `:${r.name}:` : r.emoji}
          onClick={() => void toggleReaction(qc, channelId, messageId, r.emoji, !r.me, { url: r.url, name: r.name })}
          className={`flex h-6 items-center gap-1 rounded-md border px-1.5 text-sm ${
            r.me ? 'border-accent bg-accent/20' : 'border-transparent bg-surface-1 hover:border-surface-3'
          }`}
        >
          {r.url ? <img src={r.url} alt={r.name} className="h-4 w-4 object-contain" /> : <span>{r.emoji}</span>}
        </button>
        <button className="px-1 text-xs text-fg-muted" aria-label={`Ver quién reaccionó con ${r.name ?? r.emoji}`} onClick={() => setViewing(r)}>{r.count}</button>
        </div>
      ))}
      {canReact && <AddReactionButton channelId={channelId} messageId={messageId} serverId={serverId} small />}
      {viewing && createPortal(<ReactionUsers channelId={channelId} messageId={messageId} reaction={viewing} onClose={() => setViewing(null)} />, document.body)}
    </div>
  );
}

function ReactionUsers({ channelId, messageId, reaction, onClose }: { channelId: string; messageId: string; reaction: ReactionDto; onClose: () => void }) {
  const { data, error, isPending, hasNextPage, fetchNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ['reaction-users', messageId, reaction.emoji],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api<Page<UserPublic>>(`/channels/${channelId}/messages/${messageId}/reactions/${encodeURIComponent(reaction.emoji)}?limit=50${pageParam ? `&after=${pageParam}` : ''}`),
    getNextPageParam: (p) => p.next ?? undefined,
  });
  return <Modal title={`Quién ha reaccionado con ${reaction.name ? `:${reaction.name}:` : reaction.emoji}`} onClose={onClose}>
    {isPending && <ListSkeleton rows={3} />}{error && <p role="alert" className="field-error">{error.message}</p>}
    <ul className="scroll-list">{data?.pages.flatMap((p) => p.items).map((u) => <li key={u.id} className="person-row"><Avatar user={u} size={32} />{displayName(u)}</li>)}</ul>
    {hasNextPage && <button className="btn-secondary" disabled={isFetchingNextPage} onClick={() => void fetchNextPage()}>Cargar más</button>}
  </Modal>;
}

/** Botón que abre el selector (lazy) en un portal: las filas virtualizadas usan transform y lo recortarían. */
export function AddReactionButton({
  channelId,
  messageId,
  serverId,
  small,
}: {
  channelId: string;
  messageId: string;
  serverId: string | null;
  small?: boolean;
}) {
  const qc = useQueryClient();
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  function open(e: React.MouseEvent<HTMLButtonElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const h = 352;
    const w = Math.min(352, window.innerWidth - 32);
    setPos({
      top: r.bottom + h + 8 > window.innerHeight ? Math.max(8, r.top - h - 4) : r.bottom + 4,
      left: Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8)),
    });
  }

  const pick = (em: PickedEmoji) => {
    setPos(null);
    void toggleReaction(qc, channelId, messageId, em.key, true, { url: em.url, name: em.name });
  };

  return (
    <>
      <button
        type="button"
        title="Añadir reacción"
        aria-label="Añadir reacción"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => (pos ? setPos(null) : open(e))}
        className={
          small
            ? 'reaction-add'
            : 'tool-button'
        }
      >
        <Icon name="add_reaction" size={small ? 16 : 18} />
      </button>
      {pos &&
        createPortal(
          <div className="fixed z-50" style={pos}>
            <Suspense fallback={<div className="h-[22rem] w-[22rem] rounded-lg bg-surface-1 shadow-2xl" />}>
              <EmojiPicker serverId={serverId} onClose={() => setPos(null)} onPick={pick} />
            </Suspense>
          </div>,
          document.body,
        )}
    </>
  );
}
