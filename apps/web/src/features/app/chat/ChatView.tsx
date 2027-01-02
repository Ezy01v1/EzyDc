import { useQuery } from '@tanstack/react-query';
import type { ChannelDto, MessageDto } from '@ezydc/shared';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Virtuoso } from 'react-virtuoso';
import { api } from '../../../lib/api';
import { subscribeChannel } from '../../../lib/socket';
import { isMuted, localAck, refreshServerBadges, toggleMute, useReadIndex } from '../../../lib/unread';
import { useAuth } from '../../../stores/auth';
import { useLive } from '../../../stores/live';
import { useMessages } from '../messageCache';
import { type ChatContext, ChatCtx } from './chatContext';
import { CallEvent } from './CallEvent';
import { Composer } from './Composer';
import { MessageItem } from './MessageItem';
import { TypingIndicator } from './TypingIndicator';
import { Modal } from '../../../components/Modal';
import { MessageReferences } from './MessageReferences';
import { Icon } from '../../../components/Icon';
import { ListSkeleton } from '../../../components/States';
import { dayLabel } from '../../../lib/format';



/** Índice base alto para que Virtuoso pueda "prepend" páginas antiguas sin saltos de scroll. */
const BASE_INDEX = 1_000_000;
const GROUP_WINDOW_MS = 5 * 60_000;
const ACK_DELAY_MS = 700;

export default function ChatView({
  channel,
  title,
  leading,
  eyebrow,
  subtitle,
  backTo,
  onBack,
  pane = false,
  bare = false,
  intro,
  canSend,
  canManageMessages,
  context,
  headerActions,
  banner,
  slot = 'main',
}: {
  channel: ChannelDto;
  title: string;
  /** Avatar u otro elemento antes del título. */
  leading?: ReactNode;
  /** Texto pequeño encima del título (comunidad de la que viene). */
  eyebrow?: string;
  subtitle?: ReactNode;
  /** Volver, en móvil. */
  backTo?: string;
  onBack?: () => void;
  /** Dentro de la bandeja: sin botón de volver ni de silenciar. */
  pane?: boolean;
  /** Dentro de una sala de voz: sin cabecera. */
  bare?: boolean;
  /** Sustituye al saludo del principio (en un hilo, el mensaje original). */
  intro?: ReactNode;
  canSend: boolean;
  canManageMessages: boolean;
  context: ChatContext;
  headerActions?: ReactNode;
  /** Franja bajo la cabecera (llamada en marcha). */
  banner?: ReactNode;
  slot?: 'main' | 'thread';
}) {
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isPending } = useMessages(channel.id);
  const [pins, setPins] = useState(false);
  const [params, setParams] = useSearchParams();
  const thread = params.get('thread');
  const at = (thread ? slot === 'thread' && thread === channel.id : slot === 'main') ? params.get('at') : null;
  const history = useQuery({
    queryKey: ['message-context', channel.id, at],
    queryFn: ({ signal }) => api<MessageDto[]>(`/channels/${channel.id}/messages?around=${encodeURIComponent(at!)}`, { signal }),
    enabled: !!at,
  });
  const latestView = () => setParams((p) => { const next = new URLSearchParams(p); next.delete('at'); return next; });
  const idx = useReadIndex();
  const me = useAuth((s) => s.user?.id);
  const muted = isMuted(idx, channel.id);
  const name = context.serverId && channel.type !== 'THREAD' && channel.type !== 'VOICE' ? `#${title}` : title;
  const Shell = bare ? 'section' : 'main';

  // Solo este canal recibe payloads completos por el socket.
  useEffect(() => {
    subscribeChannel(channel.id, slot);
    return () => {
      subscribeChannel(null, slot);
      if (useLive.getState().replyTo?.channelId === channel.id) useLive.getState().set({ replyTo: null });
    };
  }, [channel.id, slot]);

  const liveMessages = useMemo(() => (data ? [...data.pages].reverse().flat() : []), [data]);
  const messages = at ? history.data ?? [] : liveMessages;
  const selected = at ? messages.findIndex((m) => m.id === at) : -1;
  // Solo las páginas antiguas desplazan el índice; los mensajes nuevos se añaden al final.
  const olderCount = !at && data ? data.pages.slice(1).reduce((n, p) => n + p.length, 0) : 0;
  const latestId = [...liveMessages].reverse().find((m) => !m.pending)?.id;
  const lastRead = idx.states.get(channel.id)?.lastReadMessageId ?? null;
  const pendingMentions = idx.states.get(channel.id)?.mentionCount ?? 0;
  // Último leído AL ABRIR el canal: la línea "NUEVOS" no desaparece cuando se hace el ack.
  const marker = useRef<{ channelId: string; lastRead: string | null } | null>(null);
  if (marker.current?.channelId !== channel.id) marker.current = { channelId: channel.id, lastRead };
  const unreadFrom = marker.current.lastRead;

  // Marcar como leído: al abrir, al llegar mensajes con la ventana enfocada y al volver a la pestaña.
  useEffect(() => {
    if (!latestId || params.get('at')) return;
    const needsAck = () => (!lastRead || latestId > lastRead || pendingMentions > 0) && document.hasFocus();
    let timer: number | undefined;
    const schedule = () => {
      if (!needsAck()) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        localAck(channel.id, latestId);
        refreshServerBadges();
        void api(`/channels/${channel.id}/ack`, { method: 'POST', body: { messageId: latestId } }).catch(() => {});
      }, ACK_DELAY_MS);
    };
    schedule();
    window.addEventListener('focus', schedule);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', schedule);
    };
  }, [channel.id, latestId, lastRead, pendingMentions, params]);

  return (
    <ChatCtx.Provider value={context}>
      <Shell aria-label={bare ? `Chat de ${title}` : undefined} className={`chat-panel ${slot === 'thread' ? 'thread-chat' : ''} ${pane ? 'chat-pane' : ''}`}>
        {(!bare || at) && <header className="chat-panel-header">
          {backTo && <Link className="icon-button chat-back" to={backTo} aria-label="Volver"><Icon name="arrow_back" /></Link>}
          {onBack && <button className="icon-button chat-back" onClick={onBack} aria-label="Volver"><Icon name="arrow_back" /></button>}
          {leading}
          <div className="chat-title">
            {eyebrow && <span className="chat-eyebrow">{eyebrow}</span>}
            <h1>{name}</h1>
            {subtitle && <p>{subtitle}</p>}
          </div>
          {channel.topic && !pane && <p className="chat-topic">{channel.topic}</p>}
          <div className="chat-actions">
            {headerActions}
            {!pane && <button type="button" className="icon-button" title="Mensajes fijados" aria-label="Mensajes fijados" onClick={() => setPins(true)}><Icon name="keep" /></button>}
            {at && <button type="button" className="btn-secondary btn-sm" onClick={latestView}>Volver al presente</button>}
            {!pane && (!context.serverId || slot === 'thread') && (
              <button className="icon-button" title={muted ? 'Dejar de silenciar' : 'Silenciar'} aria-label={muted ? 'Dejar de silenciar' : 'Silenciar'} aria-pressed={muted} onClick={() => void toggleMute(channel.id, !muted)}>
                <Icon name={muted ? 'notifications_off' : 'notifications'} />
              </button>
            )}
          </div>
        </header>}
        {banner}

        {params.get('welcome') === '1' && slot === 'main' && <div className="notice mx-3 flex justify-between">
          <span>Ya eres miembro de la comunidad. Puedes saludar en este canal.</span>
          <button className="btn-secondary btn-sm" onClick={() => setParams((p) => { const next = new URLSearchParams(p); next.delete('welcome'); return next; })}>Listo</button>
        </div>}
        <div className="min-h-0 flex-1">
          {(at ? history.isPending : isPending) ? (
            <ListSkeleton label="Cargando mensajes" />
          ) : at && history.isError ? (
            <p role="alert" className="p-4">No se pudo abrir el mensaje. Puede haberse eliminado o estar en un canal sin acceso.</p>
          ) : (
            <Virtuoso
              key={`${channel.id}:${at ?? ""}`}
              className="h-full"
              data={messages}
              firstItemIndex={BASE_INDEX - olderCount}
              initialTopMostItemIndex={selected >= 0 ? { index: selected, align: 'center' } : { index: 'LAST', align: 'end' }}
              followOutput={(atBottom) => (atBottom ? 'smooth' : false)}
              atBottomThreshold={120}
              increaseViewportBy={{ top: 400, bottom: 200 }}
              startReached={() => {
                if (!at && hasNextPage && !isFetchingNextPage) void fetchNextPage();
              }}
              computeItemKey={(_, m) => m.nonce ?? m.id}
              components={{
                Header: () => (
                  <div className="chat-history-intro">
                    {at ? null : hasNextPage ? (
                      <p className="text-center text-xs text-fg-subtle">{isFetchingNextPage ? 'Cargando…' : ' '}</p>
                    ) : intro ?? (
                      <>
                        <h2>{name}</h2>
                        <p>{channel.type === 'THREAD' ? 'Aquí empieza el hilo.' : channel.type === 'VOICE' ? 'Aquí empieza el chat de la sala.' : context.serverId ? 'Aquí empieza el canal.' : 'Aquí empieza vuestra conversación.'}</p>
                      </>
                    )}
                  </div>
                ),
                Footer: () => <div className="h-2" />,
              }}
              itemContent={(index, m) => {
                const prev = messages[index - (BASE_INDEX - olderCount) - 1];
                const grouped =
                  !!prev &&
                  !m.replyTo &&
                  prev.type !== 'CALL' &&
                  prev.author?.id === m.author?.id &&
                  new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() < GROUP_WINDOW_MS;
                // Línea "Nuevos" encima del primer mensaje no leído (si no es mío).
                const newDay = !prev || new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
                const firstUnread = !!unreadFrom && !!prev && prev.id <= unreadFrom && m.id > unreadFrom && m.author?.id !== me;
                return (
                  <>
                    {newDay && <div className="day-separator" role="separator"><span>{dayLabel(m.createdAt)}</span></div>}
                    {firstUnread && <div className="new-separator" role="separator"><span>NUEVOS</span></div>}
                    {m.type === 'CALL' ? <CallEvent message={m} /> : <MessageItem message={m} targeted={m.id === at} grouped={grouped && !firstUnread && !newDay} canManage={canManageMessages} />}
                  </>
                );
              }}
            />
          )}
        </div>

        {pins && <Modal title="Mensajes fijados" onClose={() => setPins(false)}>
          <MessageReferences channelId={channel.id} onOpen={() => setPins(false)} />
        </Modal>}
        <div className="composer-container">
          <TypingIndicator channelId={channel.id} />
          <Composer key={channel.id} channel={channel} placeholderName={name} thread={channel.type === 'THREAD'} disabled={!canSend} />
        </div>
      </Shell>
    </ChatCtx.Provider>
  );
}
