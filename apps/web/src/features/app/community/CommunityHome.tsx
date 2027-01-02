import { hasPermission, type InboxItem, Permission, type ServerDetail, type ServerOverview } from '@ezydc/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Avatar, SpaceIcon } from '../../../components/Avatar';
import { Icon } from '../../../components/Icon';
import { EmptyState, ErrorState } from '../../../components/States';
import { api } from '../../../lib/api';
import { displayName, listTime, plural, relativeTime } from '../../../lib/format';
import { qk } from '../../../lib/queryClient';
import { isMuted, isUnread, mentionCount, useReadIndex } from '../../../lib/unread';
import { InviteModal } from '../modals/InviteModal';
import { itemPath, itemTitle } from '../pages/InboxPage';
import { useJoinRoom } from '../useRooms';
import { channelIcon } from './ChannelSidebar';
import { CommunityMenu } from './CommunityMenu';
import { useOccupants } from './useOccupants';

/** Portada: qué pasa en la comunidad y por dónde entrar. */
export function CommunityHome({ server }: { server: ServerDetail }) {
  const navigate = useNavigate();
  const join = useJoinRoom();
  const [inviting, setInviting] = useState(false);
  const canInvite = hasPermission(BigInt(server.myPermissions), Permission.CREATE_INVITE);
  const idx = useReadIndex();
  const occupants = useOccupants(server);
  const overview = useQuery({ queryKey: qk.overview(server.id), queryFn: () => api<ServerOverview>(`/servers/${server.id}/overview`), staleTime: 10_000 });
  const inbox = useQuery({ queryKey: qk.inbox, queryFn: () => api<InboxItem[]>('/users/me/inbox'), staleTime: 10_000 });
  const text = server.channels.filter((c) => c.type === 'TEXT' || c.type === 'ANNOUNCEMENT').sort((a, b) => a.position - b.position);
  const voice = server.channels.filter((c) => c.type === 'VOICE').sort((a, b) => (occupants?.[b.id]?.length ?? 0) - (occupants?.[a.id]?.length ?? 0) || a.position - b.position);
  const canJoin = (id: string) => hasPermission(BigInt(server.channelPermissions[id] ?? '0'), Permission.CONNECT);
  const room = voice.find((v) => canJoin(v.id));
  const enter = (c: { id: string; name: string | null }) => join({ channelId: c.id, name: c.name ?? 'Voz', serverId: server.id, serverName: server.name });
  const about = server.description ?? text[0]?.topic;
  const dms = (inbox.data ?? []).filter((i) => !i.serverId).slice(0, 3);
  // Primero lo que te menciona, luego lo no leído.
  const rank = (id: string, last: string | null) => (mentionCount(idx, id) ? 2 : !isMuted(idx, server.id, id) && isUnread(idx, id, last) ? 1 : 0);
  const featured = [...text].sort((a, b) => rank(b.id, b.lastMessageId) - rank(a.id, a.lastMessageId)).slice(0, 6);

  return (
    <main className="page community-home">
      <section className="hero" data-small={text.length <= 3 || undefined}>
        <div className="hero-body">
          <p className="hero-meta">{overview.data ? <><span className="tag tag-accent"><span className="live-dot" />{overview.data.onlineCount} en línea</span>{plural(overview.data.memberCount, 'miembro', 'miembros')}</> : <span className="skeleton h-5 w-40" />}</p>
          <h1>{server.name}</h1>
          {about && <p>{about}</p>}
          <div className="page-actions">
            <button className="btn-primary" disabled={!text[0]} onClick={() => navigate(`/channels/${server.id}/${text[0]!.id}`)}><Icon name="chat_bubble" size={18} />Abrir chat</button>
            {room && <button className="btn-secondary" onClick={() => enter(room)}><Icon name="headphones" size={18} />Entrar a voz</button>}
            {canInvite && <button className="btn-secondary" onClick={() => setInviting(true)}><Icon name="person_add" size={18} />Invitar</button>}
            <CommunityMenu server={server} align="start" />
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">{server.iconUrl ? <img src={server.iconUrl} alt="" /> : <SpaceIcon name={server.name} iconUrl={null} size={104} />}</div>
      </section>
      <div className="home-columns">
        <div className="grid min-w-0 content-start gap-6">
          <section aria-labelledby="destacados">
            <div className="section-head"><h2 id="destacados">Canales destacados</h2><small>{plural(text.length, 'canal', 'canales')}</small></div>
            {!text.length && <EmptyState icon="tag" title="No hay canales visibles">Cuando tengas acceso a alguno, aparecerá aquí.</EmptyState>}
            <div className="channel-cards">
              {featured.map((c) => {
                const mentions = mentionCount(idx, c.id);
                const unread = rank(c.id, c.lastMessageId) > 0;
                const last = overview.data?.previews[c.id];
                return (
                  <Link key={c.id} to={`/channels/${server.id}/${c.id}`} className="card channel-card" data-mention={mentions > 0 || undefined}>
                    <span className="channel-card-head"><h3><Icon name={channelIcon(c)} size={18} />{c.name}</h3>{mentions > 0 ? <span className="tag tag-solid">{mentions > 1 ? `${mentions} menciones` : 'Mención'}</span> : unread ? <span className="tag tag-accent">Nuevo</span> : null}</span>
                    {last ? <p><strong>{displayName(last.author)}:</strong> {last.text || plural(last.attachments, 'archivo adjunto', 'archivos adjuntos')}</p> : <p>{c.topic || 'Todavía no hay mensajes.'}</p>}
                    <span className="channel-card-foot">{last ? relativeTime(last.createdAt) : 'Sé quien empiece'}<Icon name="chevron_right" size={18} /></span>
                  </Link>
                );
              })}
            </div>
            {text.length > featured.length && (
              <details className="more-channels"><summary>Ver los {text.length} canales</summary>{text.map((c) => <Link key={c.id} className="nav-item" to={`/channels/${server.id}/${c.id}`}><Icon name={channelIcon(c)} size={18} />{c.name}</Link>)}</details>
            )}
          </section>
          {(overview.isError || !!overview.data?.threads.length) && <section aria-labelledby="hilos">
            <div className="section-head"><h2 id="hilos">Hilos activos</h2></div>
            {!overview.data ? <ErrorState title="No se pudo cargar el resumen" error={overview.error} onRetry={() => void overview.refetch()} />
              : <div className="grid gap-3">{overview.data.threads.map((t) => (
                  <Link key={t.id} className="card thread-card" to={`/channels/${server.id}/${t.parentId}?thread=${t.id}`}>
                    <span className="tag-line"><Icon name="forum" size={16} />#{t.parentName}{isUnread(idx, t.id, t.lastMessageId) && <span className="unread-dot" aria-label="Sin leer" />}</span>
                    <h3>{t.name}</h3>
                    {t.last && <p>{t.last.text}</p>}
                    <small>{plural(t.replies, 'respuesta', 'respuestas')}{t.last && ` · Última de ${displayName(t.last.author)}, ${relativeTime(t.last.createdAt)}`}</small>
                  </Link>))}</div>}
          </section>}
        </div>
        <aside className="grid content-start gap-4">
          {voice.length > 0 && (
            <section className="card" aria-labelledby="sala">
              <div className="section-head"><h2 id="sala">{occupants?.[voice[0]!.id]?.length ? 'Sala en vivo' : 'Salas de voz'}</h2>{!!occupants?.[voice[0]!.id]?.length && <span className="tag tag-accent">Voz activa</span>}</div>
              <div className="grid gap-3">
                {voice.slice(0, 3).map((v) => {
                  const inside = occupants?.[v.id] ?? [];
                  return (
                    <div key={v.id} className="card-inset">
                      <strong className="flex items-center gap-2"><Icon name={canJoin(v.id) ? 'headphones' : 'lock'} size={18} /><span className="truncate">{v.name}</span></strong>
                      <small>{inside.length ? inside.map((o) => displayName(o.user)).join(', ') : 'Sala vacía'}</small>
                      {inside.length > 0 && <span className="avatar-stack">{inside.slice(0, 6).map((o) => <Avatar key={o.user.id} user={o.user} size={28} />)}</span>}
                      <button className={inside.length ? 'btn-primary' : 'btn-secondary'} disabled={!canJoin(v.id)} onClick={() => enter(v)}>{canJoin(v.id) ? 'Entrar a voz' : 'Sin permiso'}</button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
          {dms.length > 0 && (
            <section className="card" aria-labelledby="directos">
              <div className="section-head"><h2 id="directos">Mensajes directos</h2><small>Recientes</small></div>
              {dms.map((i) => <Link key={i.channelId} to={itemPath(i)} className="person-row person-link"><Avatar user={i.recipients[0] ?? null} size={36} /><span className="min-w-0 flex-1"><strong className="block truncate">{itemTitle(i)}</strong><small className="block truncate">{i.last.text}</small></span><time>{listTime(i.last.createdAt)}</time></Link>)}
            </section>
          )}
        </aside>
      </div>
      {inviting && <InviteModal serverId={server.id} serverName={server.name} channels={server.channels} onClose={() => setInviting(false)} />}
    </main>
  );
}
