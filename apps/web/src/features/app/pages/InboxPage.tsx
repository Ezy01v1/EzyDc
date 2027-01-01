import type { ChannelType, InboxItem, MessageDto, ServerDetail, ServerListItem } from '@ezydc/shared';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Avatar, SpaceIcon } from '../../../components/Avatar';
import { Icon } from '../../../components/Icon';
import { EmptyState, ErrorState, ListSkeleton } from '../../../components/States';
import { api } from '../../../lib/api';
import { displayName, listTime, plainText, plural } from '../../../lib/format';
import { lastServer } from '../../../lib/lastServer';
import { qk } from '../../../lib/queryClient';
import { isMuted, isUnread, mentionCount, type ReadIndex, useReadIndex } from '../../../lib/unread';
import { useMediaQuery } from '../../../lib/useMediaQuery';
import { useLive } from '../../../stores/live';
import { openSettings } from '../../../stores/ui';
import { MessageReferences } from '../chat/MessageReferences';
import { ConversationPane } from '../ConversationPane';
import { NewDmModal } from '../dms/NewDmModal';
import { occupiedRooms, useJoinRoom, useRooms } from '../useRooms';

type Filter = 'all' | 'mentions' | 'direct' | 'threads' | 'saved';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Todo' },
  { id: 'mentions', label: 'Menciones' },
  { id: 'direct', label: 'Directos' },
  { id: 'threads', label: 'Hilos' },
  { id: 'saved', label: 'Guardados' },
];

export const itemTitle = (i: InboxItem) =>
  i.serverId ? (i.type === 'THREAD' ? (i.name ?? 'Hilo') : `#${i.name}`) : (i.name ?? (i.recipients.map(displayName).join(', ') || 'Grupo vacío'));
export const itemPath = (i: InboxItem) =>
  !i.serverId ? `/channels/@me/${i.channelId}` : i.type === 'THREAD' ? `/channels/${i.serverId}/${i.parentId}?thread=${i.channelId}` : `/channels/${i.serverId}/${i.channelId}`;
const itemPlace = (i: InboxItem) =>
  i.type === 'DM' ? 'Mensaje directo' : i.type === 'GROUP_DM' ? `Grupo · ${i.recipients.length + 1} personas` : i.type === 'THREAD' ? `#${i.parentName} · ${i.serverName}` : i.serverName;

export function InboxPage({ servers }: { servers: ServerListItem[] }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [selected, setSelected] = useState<InboxItem | null>(null);
  const [creating, setCreating] = useState(false);
  const wide = useMediaQuery('(min-width: 1024px)');
  const navigate = useNavigate();
  const idx = useReadIndex();
  const inbox = useQuery({ queryKey: qk.inbox, queryFn: () => api<InboxItem[]>('/users/me/inbox'), staleTime: 10_000 });
  const items = (inbox.data ?? []).filter((i) => filter === 'all' || (filter === 'direct' ? !i.serverId : i.type === 'THREAD'));

  const open = (i: InboxItem) => (wide ? setSelected(i) : navigate(itemPath(i)));

  return (
    <div className="inbox">
      <InboxAside servers={servers} />
      <section className="inbox-list" aria-label="Inicio de conversaciones">
        <div className="page-head">
          <h1>Inicio de conversaciones</h1>
          <button className="icon-button" aria-label="Nuevo mensaje" title="Nuevo mensaje" onClick={() => setCreating(true)}><Icon name="edit_square" /></button>
        </div>
        <div className="chips" role="group" aria-label="Filtrar">
          {FILTERS.map((f) => <button key={f.id} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</button>)}
        </div>
        {filter === 'mentions' ? <Mentions />
          : filter === 'saved' ? <MessageReferences />
          : inbox.isPending ? <ListSkeleton rows={6} label="Cargando conversaciones" />
          : inbox.error && !inbox.data ? <ErrorState title="No se pudo cargar la bandeja" error={inbox.error} onRetry={() => void inbox.refetch()} />
          : items.length === 0 ? (
            <EmptyState
              icon={filter === 'threads' ? 'forum' : 'chat_bubble'}
              title={filter === 'threads' ? 'No hay hilos activos' : 'Aún no tienes conversaciones'}
              action={filter === 'threads' ? undefined : <button className="btn-primary" onClick={() => setCreating(true)}><Icon name="edit_square" size={18} />Iniciar conversación</button>}
            >
              {filter === 'threads' ? 'Abre un hilo desde cualquier mensaje para seguir un tema aparte.' : 'Escribe a alguien o únete a una comunidad para empezar.'}
            </EmptyState>
          ) : (
            <ul className="rows">
              {items.map((i) => <li key={i.channelId}><InboxRow item={i} idx={idx} active={wide && selected?.channelId === i.channelId} onOpen={() => open(i)} /></li>)}
            </ul>
          )}
        <MobileSpaces servers={servers} />
      </section>
      {wide && (
        <section className="inbox-pane" aria-label="Vista de la conversación">
          {selected ? <ConversationPane key={selected.channelId} item={inbox.data?.find((i) => i.channelId === selected.channelId) ?? selected} />
            : <EmptyState icon="forum" title="Elige una conversación">Aquí podrás leerla y responder sin salir de la bandeja.</EmptyState>}
        </section>
      )}
      {creating && <NewDmModal onClose={() => setCreating(false)} />}
    </div>
  );
}

function InboxRow({ item, idx, active, onOpen }: { item: InboxItem; idx: ReadIndex; active: boolean; onOpen: () => void }) {
  const presence = useLive((s) => (item.type === 'DM' && item.recipients[0] ? s.presence[item.recipients[0].id] : undefined));
  const muted = isMuted(idx, item.channelId, item.serverId, item.parentId);
  const unread = !muted && isUnread(idx, item.channelId, item.last.id);
  const mentions = item.serverId ? mentionCount(idx, item.channelId) : 0;
  const text = item.last.text || (item.last.attachments ? plural(item.last.attachments, 'archivo adjunto', 'archivos adjuntos') : 'Mensaje');
  const showAuthor = item.type !== 'DM';
  return (
    <button type="button" className="row" data-unread={unread || undefined} data-active={active || undefined} onClick={onOpen}>
      <span className="row-avatar">
        {item.type === 'DM' ? <Avatar user={item.recipients[0] ?? null} size={40} presence={presence} />
          : <span className="glyph"><Icon name={item.type === 'GROUP_DM' ? 'group' : item.type === 'THREAD' ? 'forum' : item.type === 'ANNOUNCEMENT' ? 'campaign' : 'tag'} /></span>}
      </span>
      <span className="row-main">
        <span className="row-top"><strong>{itemTitle(item)}</strong><time dateTime={item.last.createdAt}>{listTime(item.last.createdAt)}</time></span>
        <span className="row-place">{itemPlace(item)}{item.replies !== null && ` · ${plural(item.replies, 'respuesta', 'respuestas')}`}</span>
        <span className="row-text">{showAuthor && item.last.author ? `${displayName(item.last.author)}: ` : ''}{text}</span>
      </span>
      {mentions > 0 ? <span className="tag tag-accent">Mención</span> : unread ? <span className="unread-dot" aria-label="Sin leer" /> : null}
    </button>
  );
}

interface MentionResult { items: { message: MessageDto; serverId: string | null; channelName: string | null; channelType: ChannelType; parentId: string | null }[]; next: string | null }

function Mentions() {
  const q = useInfiniteQuery({
    queryKey: qk.mentions,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api<MentionResult>(`/users/me/mentions?limit=30${pageParam ? `&before=${pageParam}` : ''}`),
    getNextPageParam: (p) => p.next ?? undefined,
  });
  if (q.isPending) return <ListSkeleton label="Cargando menciones" />;
  if (q.error && !q.data) return <ErrorState title="No se pudieron cargar las menciones" error={q.error} onRetry={() => void q.refetch()} />;
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  if (!items.length && !q.hasNextPage) return <EmptyState icon="notifications" title="Sin menciones">Cuando alguien te nombre o te responda, lo verás aquí.</EmptyState>;
  return (
    <>
      <ul className="rows">
        {items.map(({ message: m, serverId, channelName, channelType, parentId }) => (
          <li key={m.id}>
            <Link className="row" to={`/channels/${serverId ?? '@me'}/${parentId ?? m.channelId}${parentId ? `?thread=${m.channelId}` : ''}`}>
              <span className="row-avatar"><Avatar user={m.author} size={40} /></span>
              <span className="row-main">
                <span className="row-top"><strong>{displayName(m.author)}</strong><time dateTime={m.createdAt}>{listTime(m.createdAt)}</time></span>
                <span className="row-place">{!serverId ? 'Mensaje directo' : channelType === 'TEXT' || channelType === 'ANNOUNCEMENT' ? `#${channelName}` : channelName}</span>
                <span className="row-text">{plainText(m)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {q.hasNextPage && <button className="btn-secondary m-4" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>{q.isFetchingNextPage ? 'Cargando…' : 'Cargar más'}</button>}
    </>
  );
}

function useActiveServer(servers: ServerListItem[]) {
  const last = lastServer();
  return servers.find((s) => s.id === last) ?? servers[0];
}

function InboxAside({ servers }: { servers: ServerListItem[] }) {
  const server = useActiveServer(servers);
  const idx = useReadIndex();
  const { data } = useQuery({ queryKey: qk.server(server?.id ?? ''), queryFn: () => api<ServerDetail>(`/servers/${server!.id}`), enabled: !!server });
  const rooms = occupiedRooms(useRooms().data).slice(0, 4);
  const channels = (data?.channels ?? []).filter((c) => c.type === 'TEXT' || c.type === 'ANNOUNCEMENT').sort((a, b) => a.position - b.position).slice(0, 8);
  return (
    <aside className="inbox-aside" aria-label="Tu espacio">
      {server ? (
        <>
          <h2 className="eyebrow">Comunidad activa</h2>
          <Link className="aside-title" to={`/channels/${server.id}`}>{server.name}</Link>
          <nav aria-label={`Canales de ${server.name}`}>
            {channels.map((c) => {
              const mentions = mentionCount(idx, c.id);
              const unread = !isMuted(idx, server.id, c.id) && isUnread(idx, c.id, c.lastMessageId);
              return (
                <Link key={c.id} className="nav-item" data-unread={unread || undefined} to={`/channels/${server.id}/${c.id}`}>
                  <Icon name={c.type === 'ANNOUNCEMENT' ? 'campaign' : 'tag'} size={18} /><span className="truncate">{c.name}</span>
                  {mentions > 0 ? <span className="count">{mentions}</span> : unread && <span className="unread-dot" aria-label="Sin leer" />}
                </Link>
              );
            })}
          </nav>
        </>
      ) : (
        <>
          <h2 className="eyebrow">Comunidades</h2>
          <p className="hint">Todavía no estás en ninguna.</p>
          <Link className="btn-secondary" to="/comunidades">Crear o unirme</Link>
        </>
      )}
      {rooms.length > 0 && (
        <>
          <h2 className="eyebrow mt-6">Salas en curso</h2>
          {rooms.map(({ server: s, room }) => (
            <Link key={room.channelId} className="room-chip" to={`/channels/${s.id}/${room.channelId}`}>
              <span><strong>{room.name}</strong><small>{plural(room.occupants.length, 'persona conectada', 'personas conectadas')}</small></span><span className="live-dot" />
            </Link>
          ))}
        </>
      )}
      <div className="aside-foot">
        <Link className="nav-item" to="/amigos"><Icon name="group" size={18} />Amigos</Link>
        <button className="nav-item" onClick={() => openSettings()}><Icon name="tune" size={18} />Preferencias</button>
      </div>
    </aside>
  );
}

/** En móvil, acceso compacto a la comunidad y a la sala con gente. */
function MobileSpaces({ servers }: { servers: ServerListItem[] }) {
  const server = useActiveServer(servers);
  const live = occupiedRooms(useRooms().data)[0];
  const join = useJoinRoom();
  return (
    <div className="mobile-spaces">
      <h2 className="eyebrow">Tu espacio activo</h2>
      {server && (
        <Link className="card card-link" to={`/channels/${server.id}`}>
          <SpaceIcon name={server.name} iconUrl={server.iconUrl} />
          <span className="min-w-0 flex-1"><strong className="block truncate">{server.name}</strong><small>{server.unread ? 'Comunidad · Con actividad nueva' : 'Comunidad · Al día'}</small></span><Icon name="chevron_right" />
        </Link>
      )}
      {live && (
        <div className="card">
          <span className="live-dot" />
          <span className="min-w-0 flex-1"><strong className="block truncate">Sala en vivo: {live.room.name}</strong><small className="truncate">{live.room.occupants.map((o) => displayName(o.user)).join(', ')}</small></span>
          <button className="btn-primary" disabled={!live.room.canConnect} onClick={() => join({ channelId: live.room.channelId, name: live.room.name ?? 'Voz', serverId: live.server.id, serverName: live.server.name })}>Entrar a voz</button>
        </div>
      )}
      <Link className="card card-link" to="/amigos"><span className="glyph"><Icon name="group" /></span><strong className="flex-1">Amigos</strong><Icon name="chevron_right" /></Link>
    </div>
  );
}
