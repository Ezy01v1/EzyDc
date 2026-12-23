import type { ServerSummary, VoiceRoom } from '@ezydc/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { Avatar } from '../../../components/Avatar';
import { Icon } from '../../../components/Icon';
import { EmptyState, ErrorState, ListSkeleton } from '../../../components/States';
import { displayName, plural } from '../../../lib/format';
import { useMediaQuery } from '../../../lib/useMediaQuery';
import { useCallStore } from '../../../stores/call';
import { MicTest } from '../call/MicTest';
import { useJoinRoom, useRooms } from '../useRooms';

export default function RoomsPage() {
  const rooms = useRooms();
  const [picked, setPicked] = useState<string | null>(null);
  const wide = useMediaQuery('(min-width: 1024px)');
  const all = (rooms.data ?? []).flatMap((s) => s.rooms.map((room) => ({ server: s.server, room })));
  const current = all.find((r) => r.room.channelId === picked) ?? all.find((r) => r.room.occupants.length) ?? all.find((r) => r.room.canConnect);

  return (
    <main className="page">
      <div className="page-head"><h1>Salas</h1></div>
      {rooms.isPending ? <ListSkeleton label="Cargando salas" />
        : rooms.error && !rooms.data ? <ErrorState title="No se pudieron cargar las salas" error={rooms.error} onRetry={() => void rooms.refetch()} />
        : !all.length ? <EmptyState icon="headphones" title="No hay salas de voz" action={<Link className="btn-primary" to="/comunidades">Ver comunidades</Link>}>Aparecerán aquí cuando una de tus comunidades tenga una.</EmptyState>
        : (
          <div className="rooms-layout">
            <div className="grid content-start gap-4">
              {[...rooms.data!].sort((a, b) => people(b.rooms) - people(a.rooms)).map(({ server, rooms: list }) => {
                const active = list.filter((r) => r.occupants.length);
                const free = list.filter((r) => !r.occupants.length && r.canConnect);
                const locked = list.filter((r) => !r.occupants.length && !r.canConnect);
                const row = (room: VoiceRoom) => <RoomRow key={room.channelId} server={server} room={room} selected={wide && current?.room.channelId === room.channelId} onPick={() => setPicked(room.channelId)} />;
                return (
                  <section key={server.id} className="card room-group" aria-label={server.name}>
                    <h2>{server.name}</h2>
                    {active.length > 0 && <><h3>Salas activas</h3>{active.map(row)}</>}
                    {free.length > 0 && <><h3>Salas disponibles</h3>{free.map(row)}</>}
                    {locked.length > 0 && <><h3>Acceso restringido</h3>{locked.map(row)}</>}
                  </section>
                );
              })}
            </div>
            {wide && current && <RoomDetail server={current.server} room={current.room} />}
          </div>
        )}
    </main>
  );
}

const people = (rooms: VoiceRoom[]) => rooms.reduce((n, r) => n + r.occupants.length, 0);

function JoinButton({ server, room, primary }: { server: ServerSummary; room: VoiceRoom; primary: boolean }) {
  const join = useJoinRoom();
  const active = useCallStore((s) => s.active);
  const here = active?.channelId === room.channelId;
  if (!room.canConnect) return <span className="tag">Sin permiso para entrar</span>;
  return (
    <button className={primary ? 'btn-primary' : 'btn-secondary'} onClick={() => join({ channelId: room.channelId, name: room.name ?? 'Voz', serverId: server.id, serverName: server.name })}>
      <Icon name="headphones" size={18} />{here ? 'Abrir sala' : active ? 'Cambiar a esta sala' : 'Entrar a voz'}
    </button>
  );
}

function RoomRow({ server, room, selected, onPick }: { server: ServerSummary; room: VoiceRoom; selected: boolean; onPick: () => void }) {
  const busy = room.occupants.length > 0;
  return (
    <div className="room-row" data-active={busy || undefined} data-selected={selected || undefined} data-locked={!room.canConnect || undefined}>
      <button type="button" className="room-pick" onClick={onPick} aria-pressed={selected}>
        <Icon name={!room.canConnect ? 'lock' : busy ? 'graphic_eq' : 'volume_up'} className={busy ? 'text-accent' : ''} />
        <span className="min-w-0"><strong>{room.name}</strong>
          {busy ? <span className="room-people">{room.occupants.slice(0, 5).map((o) => <span key={o.user.id}><Avatar user={o.user} size={24} />{displayName(o.user)}</span>)}{room.occupants.length > 5 && <span>+{room.occupants.length - 5}</span>}</span>
            : <small>{room.canConnect ? 'Sala vacía' : 'Necesitas permiso'}</small>}
        </span>
      </button>
      <JoinButton server={server} room={room} primary={busy} />
    </div>
  );
}

function RoomDetail({ server, room }: { server: ServerSummary; room: VoiceRoom }) {
  return (
    <aside className="card room-detail" aria-label={`Detalle de ${room.name}`}>
      <span className="text-accent text-xs font-semibold">{server.name}</span>
      <h2>{room.name}</h2>
      <h3>{room.occupants.length ? plural(room.occupants.length, 'persona conectada', 'personas conectadas') : 'Nadie conectado todavía'}</h3>
      <ul className="grid gap-2">
        {room.occupants.map((o) => (
          <li key={o.user.id} className="person-row"><Avatar user={o.user} size={32} /><strong className="flex-1 truncate">{displayName(o.user)}</strong>{o.sharingScreen && <Icon name="screen_share" size={18} className="text-accent" />}<Icon name={o.micMuted ? 'mic_off' : 'mic'} size={18} className={o.micMuted ? '' : 'text-accent'} /></li>
        ))}
      </ul>
      <h2 className="mt-4">Prueba de micrófono</h2>
      <MicTest />
      <JoinButton server={server} room={room} primary />
    </aside>
  );
}
