import { type ChannelDto, hasPermission, Permission, type ServerDetail } from '@ezydc/shared';
import { Link } from 'react-router';
import { Avatar } from '../../../components/Avatar';
import { Icon } from '../../../components/Icon';
import { displayName, plural } from '../../../lib/format';
import { useCallStore } from '../../../stores/call';
import { useOccupants } from '../community/useOccupants';
import { MicTest } from './MicTest';
import { RoomChat } from './RoomChat';

/** Antes de entrar en una sala: quién está dentro y prueba de micrófono. */
export function VoiceLobby({ server, channel }: { server: ServerDetail; channel: ChannelDto }) {
  const { active, join } = useCallStore();
  const inside = useOccupants(server)?.[channel.id] ?? [];
  if (active?.channelId === channel.id) return null; // la sala la pinta CallSession
  const canConnect = hasPermission(BigInt(server.channelPermissions[channel.id] ?? '0'), Permission.CONNECT);
  const destination = { channelId: channel.id, name: channel.name ?? 'Voz', serverId: server.id, serverName: server.name };
  return (
    <main className="page page-narrow">
      <Link to={`/channels/${server.id}`} className="back-link"><Icon name="arrow_back" size={18} />Volver a {server.name}</Link>
      <section className="card lobby">
        <span className="empty-icon"><Icon name={canConnect ? 'headphones' : 'lock'} size={26} /></span>
        <h1>{channel.name}</h1>
        <p className="hint">{inside.length ? plural(inside.length, 'persona en la sala', 'personas en la sala') : 'No hay nadie todavía'}</p>
        {inside.length > 0 && <ul className="lobby-people">{inside.map((o) => <li key={o.user.id}><Avatar user={o.user} size={44} /><span>{displayName(o.user)}</span></li>)}</ul>}
        {canConnect ? (
          <>
            <button className="btn-primary btn-lg w-full" onClick={() => join(destination)}><Icon name="headphones" size={20} />{active ? 'Cambiar a esta sala' : 'Entrar a voz'}</button>
            {active && <p className="hint">Saldrás de {active.name}.</p>}
          </>
        ) : <p>No tienes permiso para entrar en esta sala.</p>}
        {import.meta.env.DEV && !active && <button className="text-button" onClick={() => join({ ...destination, preview: true })}>Ver controles sin llamar</button>}
      </section>
      {canConnect && <section className="card lobby-test"><h2>Prueba tu micrófono</h2><MicTest secondary /></section>}
      <section className="card room-chat"><h2>Chat de la sala</h2><RoomChat serverId={server.id} channelId={channel.id} /></section>
    </main>
  );
}
