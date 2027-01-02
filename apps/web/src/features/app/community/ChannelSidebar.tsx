import { type ChannelDto, hasPermission, Permission, type ServerDetail } from '@ezydc/shared';
import { useQueryClient } from '@tanstack/react-query';
import { type DragEvent, lazy, Suspense, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Avatar } from '../../../components/Avatar';
import { Icon } from '../../../components/Icon';
import { api } from '../../../lib/api';
import { displayName } from '../../../lib/format';
import { qk } from '../../../lib/queryClient';
import { isMuted, isUnread, mentionCount, useReadIndex } from '../../../lib/unread';
import { CreateChannelModal } from '../modals/CreateChannelModal';
import { InviteModal } from '../modals/InviteModal';
import { CommunityMenu } from './CommunityMenu';
import { useOccupants } from './useOccupants';

const ChannelSettings = lazy(() => import('../settings/ChannelSettings'));

export interface ChannelGroup { category: ChannelDto | null; channels: ChannelDto[] }

export function groupChannels(channels: ChannelDto[]): ChannelGroup[] {
  const byPos = (a: ChannelDto, b: ChannelDto) => a.position - b.position;
  const children = (parentId: string | null) => channels.filter((c) => c.type !== 'CATEGORY' && c.parentId === parentId).sort(byPos);
  return [{ category: null, channels: children(null) }, ...channels.filter((c) => c.type === 'CATEGORY').sort(byPos).map((c) => ({ category: c, channels: children(c.id) }))];
}

export const channelIcon = (c: Pick<ChannelDto, 'type'>) => (c.type === 'VOICE' ? 'headphones' : c.type === 'ANNOUNCEMENT' ? 'campaign' : 'tag');

export function ChannelSidebar({ server, activeChannelId }: { server: ServerDetail; activeChannelId?: string }) {
  const qc = useQueryClient();
  const idx = useReadIndex();
  const occupants = useOccupants(server);
  const serverMuted = isMuted(idx, server.id);
  const [creatingIn, setCreatingIn] = useState<string | null | undefined>(undefined);
  const [editing, setEditing] = useState<ChannelDto | null>(null);
  const [inviting, setInviting] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const canManage = hasPermission(BigInt(server.myPermissions), Permission.MANAGE_CHANNELS);
  const canEdit = (id: string) => {
    const p = BigInt(server.channelPermissions[id] ?? '0');
    return hasPermission(p, Permission.MANAGE_CHANNELS) || hasPermission(p, Permission.MANAGE_ROLES);
  };
  const groups = useMemo(() => groupChannels(server.channels), [server.channels]);

  /** Soltar un canal sobre otro lo coloca antes de él (incluso en otra categoría). */
  async function onDrop(e: DragEvent, target: ChannelDto) {
    e.preventDefault();
    const dragged = server.channels.find((c) => c.id === dragId);
    setDragId(null);
    if (!dragged || dragged.id === target.id || dragged.type === 'CATEGORY' || target.type === 'CATEGORY') return;
    const siblings = server.channels.filter((c) => c.type !== 'CATEGORY' && c.parentId === target.parentId && c.id !== dragged.id).sort((a, b) => a.position - b.position);
    siblings.splice(siblings.indexOf(target), 0, { ...dragged, parentId: target.parentId });
    const positions = siblings.map((c, i) => ({ id: c.id, position: i, parentId: target.parentId }));
    // Optimista: la UI cambia al instante; si falla, se recarga del servidor.
    qc.setQueryData<ServerDetail>(qk.server(server.id), (d) =>
      d ? { ...d, channels: d.channels.map((c) => { const p = positions.find((x) => x.id === c.id); return p ? { ...c, position: p.position, parentId: p.parentId } : c; }) } : d,
    );
    try { await api(`/servers/${server.id}/channels/positions`, { method: 'PATCH', body: positions }); } catch { void qc.invalidateQueries({ queryKey: qk.server(server.id) }); }
  }

  return (
    <aside className="side-panel">
      <div className="side-head">
        <Link to={`/channels/${server.id}`} className="back-link"><Icon name="arrow_back" size={18} /><span className="truncate">{server.name}</span></Link>
        {hasPermission(BigInt(server.myPermissions), Permission.CREATE_INVITE) && <button className="icon-button" title="Invitar personas" aria-label="Invitar personas" onClick={() => setInviting(true)}><Icon name="person_add" size={18} /></button>}
        <CommunityMenu server={server} />
      </div>
      <nav aria-label="Canales">
        {groups.filter((g) => g.category || g.channels.length).map((g) => (
          <div key={g.category?.id ?? 'root'} className="channel-group">
            {g.category && (
              <h3><span className="truncate">{g.category.name}</span>{canManage && <button className="icon-button" title="Crear canal" aria-label={`Crear canal en ${g.category.name}`} onClick={() => setCreatingIn(g.category!.id)}><Icon name="add" size={16} /></button>}</h3>
            )}
            {g.channels.map((c) => {
              const active = c.id === activeChannelId;
              const muted = serverMuted || isMuted(idx, c.id);
              const unread = !active && !muted && isUnread(idx, c.id, c.lastMessageId);
              const mentions = active ? 0 : mentionCount(idx, c.id);
              const inside = c.type === 'VOICE' ? (occupants?.[c.id] ?? []) : [];
              return (
                <div key={c.id} className="channel-item">
                  <Link
                    to={`/channels/${server.id}/${c.id}`}
                    className="nav-item"
                    aria-current={active ? 'page' : undefined}
                    data-unread={unread || undefined}
                    data-muted={(muted && !active) || undefined}
                    data-dragging={dragId === c.id || undefined}
                    draggable={canManage}
                    onDragStart={() => setDragId(c.id)}
                    onDragEnd={() => setDragId(null)}
                    onDragOver={(e) => dragId && e.preventDefault()}
                    onDrop={(e) => void onDrop(e, c)}
                  >
                    <Icon name={inside.length ? 'graphic_eq' : channelIcon(c)} size={18} className={inside.length ? 'text-accent' : ''} />
                    <span className="truncate">{c.name}</span>
                    {mentions > 0 ? <span className="count">{mentions > 99 ? '99+' : mentions}</span> : unread && <span className="unread-dot" aria-label="Sin leer" />}
                  </Link>
                  {canEdit(c.id) && <button className="icon-button channel-edit" title="Ajustes del canal" aria-label={`Ajustes de ${c.name}`} onClick={() => setEditing(c)}><Icon name="settings" size={16} /></button>}
                  {inside.length > 0 && (
                    <ul className="occupants" aria-label={`En voz en ${c.name}`}>
                      {inside.map((o) => (
                        <li key={o.user.id}><Avatar user={o.user} size={20} /><span className="min-w-0 flex-1 truncate">{displayName(o.user)}</span>
                          {o.sharingScreen && <span title="Compartiendo pantalla"><Icon name="screen_share" size={15} className="text-accent" /></span>}
                          {o.micMuted && <span title="Micrófono silenciado"><Icon name="mic_off" size={15} /></span>}</li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </nav>
      {inviting && <InviteModal serverId={server.id} serverName={server.name} channels={server.channels} onClose={() => setInviting(false)} />}
      {creatingIn !== undefined && <CreateChannelModal server={server} parentId={creatingIn} onClose={() => setCreatingIn(undefined)} />}
      <Suspense fallback={null}>{editing && <ChannelSettings server={server} channel={server.channels.find((c) => c.id === editing.id) ?? editing} onClose={() => setEditing(null)} />}</Suspense>
    </aside>
  );
}
