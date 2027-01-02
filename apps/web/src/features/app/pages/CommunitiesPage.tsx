import type { ServerListItem } from '@ezydc/shared';
import { type UseQueryResult, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { communityPath } from '../../../lib/lastServer';
import { Link } from 'react-router';
import { SpaceIcon } from '../../../components/Avatar';
import { Icon } from '../../../components/Icon';
import { Menu, MenuItem } from '../../../components/Menu';
import { EmptyState, ErrorState, ListSkeleton } from '../../../components/States';
import { plural } from '../../../lib/format';
import { togglePin, usePins } from '../../../lib/pins';
import { isMuted, toggleMute, useReadIndex } from '../../../lib/unread';
import { useAuth } from '../../../stores/auth';
import { leaveServer } from '../community/actions';
import { CreateServerModal, JoinServerModal } from '../modals/AddServerModal';
import { occupiedRooms, useRooms } from '../useRooms';

export default function CommunitiesPage({ servers }: { servers: UseQueryResult<ServerListItem[]> }) {
  const qc = useQueryClient();
  const me = useAuth((s) => s.user?.id);
  const idx = useReadIndex();
  const pins = usePins();
  const live = occupiedRooms(useRooms().data);
  const [filter, setFilter] = useState('');
  const [dialog, setDialog] = useState<'create' | 'join' | null>(null);
  const term = filter.trim().toLocaleLowerCase();
  const list = (servers.data ?? [])
    .filter((s) => s.name.toLocaleLowerCase().includes(term))
    .sort((a, b) => Number(pins.includes(b.id)) - Number(pins.includes(a.id)));

  return (
    <main className="page">
      <div className="page-head">
        <h1>Tus comunidades</h1>
        <div className="page-actions">
          <button className="btn-secondary" onClick={() => setDialog('join')}><Icon name="link" size={18} /><span>Unirme<span className="hide-sm"> con invitación</span></span></button>
          <button className="btn-primary" onClick={() => setDialog('create')}><Icon name="add" size={18} />Crear comunidad</button>
        </div>
      </div>
      {servers.isPending ? <ListSkeleton label="Cargando comunidades" />
        : servers.error && !servers.data ? <ErrorState title="No se pudieron cargar tus comunidades" error={servers.error} onRetry={() => void servers.refetch()} />
        : !servers.data?.length ? (
          <EmptyState icon="groups" title="Aún no estás en ninguna comunidad" action={<button className="btn-primary" onClick={() => setDialog('create')}>Crear la primera</button>}>
            Crea la tuya o entra en una con un enlace de invitación.
          </EmptyState>
        ) : (
          <>
            <label className="search-field"><Icon name="search" size={18} /><input type="search" aria-label="Buscar en tus comunidades" placeholder="Buscar en tus comunidades…" value={filter} onChange={(e) => setFilter(e.target.value)} /></label>
            {list.length === 0 && <EmptyState icon="search" title="Sin coincidencias">Prueba con otro nombre.</EmptyState>}
            <ul className="community-grid">
              {list.map((s) => {
                const muted = isMuted(idx, s.id);
                const pinned = pins.includes(s.id);
                const room = live.find((r) => r.server.id === s.id)?.room;
                return (
                  <li key={s.id} className="card community-card">
                    <Link to={communityPath(s.id)} className="community-link" aria-label={s.name}>
                      <SpaceIcon name={s.name} iconUrl={s.iconUrl} size={48} />
                      <span className="min-w-0">
                        <h2>{s.name}{pinned && <span className="tag"><Icon name="keep" size={14} />Fijada</span>}</h2>
                        <small>{muted ? 'Silenciada' : s.unread ? 'Con actividad nueva' : 'Al día'}</small>
                      </span>
                    </Link>
                    <Menu label={`Opciones de ${s.name}`}>
                      <MenuItem icon="keep" onClick={() => togglePin(s.id)}>{pinned ? 'Dejar de fijar' : 'Fijar arriba'}</MenuItem>
                      <MenuItem icon={muted ? 'notifications' : 'notifications_off'} onClick={() => void toggleMute(s.id, !muted)}>{muted ? 'Dejar de silenciar' : 'Silenciar'}</MenuItem>
                      <MenuItem icon="logout" danger onClick={() => void leaveServer(qc, s, s.ownerId === me)}>{s.ownerId === me ? 'Eliminar comunidad' : 'Salir de la comunidad'}</MenuItem>
                    </Menu>
                    <div className="community-foot">
                      {room ? <Link className="tag tag-accent" to={`/channels/${s.id}/${room.channelId}`}><Icon name="graphic_eq" size={16} />{room.name} · {plural(room.occupants.length, 'persona en voz', 'personas en voz')}</Link> : <small>Sin salas de voz activas</small>}
                      {s.mentions > 0 ? <span className="tag tag-strong">{plural(s.mentions, 'mención', 'menciones')}</span> : s.unread && !muted ? <span className="tag">Sin leer</span> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      {dialog === 'create' && <CreateServerModal onClose={() => setDialog(null)} />}
      {dialog === 'join' && <JoinServerModal onClose={() => setDialog(null)} />}
    </main>
  );
}
