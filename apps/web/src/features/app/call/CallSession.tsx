import type { Track } from 'livekit-client';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Avatar } from '../../../components/Avatar';
import { Icon, type IconName } from '../../../components/Icon';
import { Menu, MenuItem } from '../../../components/Menu';
import { callTime, plural } from '../../../lib/format';
import { type CallDestination, roomPath, useCallStore } from '../../../stores/call';
import { openSettings } from '../../../stores/ui';
import { gbPerHour, keyLabel, RECOMMENDED_QUALITY, SCREEN_QUALITIES, useVoiceSettings } from '../../../stores/voiceSettings';
import { MiniCall, useMiniWindow } from './MiniCall';
import { MusicDock } from './MusicDock';
import { ScreenPicker } from './ScreenPicker';
import { type Call, type Tile, useCall } from './useCall';

const canShareScreen = !!navigator.mediaDevices && 'getDisplayMedia' in navigator.mediaDevices;
const gb = new Intl.NumberFormat('es', { maximumFractionDigits: 2 });

export default function CallSession({ destination, compact }: { destination: CallDestination; compact: boolean }) {
  const call = useCall(destination);
  const light = useVoiceSettings((s) => s.settings.lightMode);
  useEffect(() => {
    document.documentElement.toggleAttribute('data-light-call', light);
    return () => document.documentElement.removeAttribute('data-light-call');
  }, [light]);
  const displayCall = light ? { ...call, tiles: call.tiles.map((tile) => tile.me ? { ...tile, track: undefined, stream: undefined } : tile) } : call;
  const leave = useCallStore((s) => s.leave);
  const navigate = useNavigate();
  const mini = useMiniWindow(call.status === 'connected' || call.status === 'reconnecting');
  const [music, setMusic] = useState(false);
  const extras = { mini, music, toggleMusic: () => setMusic((v) => !v) };
  return (
    <>
      <div ref={call.audioRef} hidden />
      {!destination.preview && <MusicDock channelId={destination.channelId} canControl={call.canSpeak} open={music} onOpen={setMusic} />}
      {mini.window && <MiniCall target={mini.window} call={displayCall} name={destination.name} onLeave={leave} />}
      {call.picking && <ScreenPicker onDone={call.picking} direct={call.pickingDirect} />}
      {compact ? <CallBar extras={extras} call={call} destination={destination} onLeave={leave} />
        : <CallRoom extras={extras} call={displayCall} destination={destination} onLeave={() => { leave(); navigate(`/channels/${destination.serverId}`); }} />}
    </>
  );
}

interface Extras { mini: ReturnType<typeof useMiniWindow>; music: boolean; toggleMusic: () => void }
function ExtraControls({ extras, disabled }: { extras: Extras; disabled: boolean }) {
  return (
    <>
      <Control icon="music_note" label="Música" on={extras.music} disabled={disabled} onClick={extras.toggleMusic} />
      {extras.mini.supported && <Control icon="pip" label="Ventana mini" on={!!extras.mini.window} disabled={disabled} onClick={extras.mini.toggle} />}
    </>
  );
}

export function Control({ icon, label, on, danger, ...rest }: { icon: IconName; label: string; on?: boolean; danger?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={`call-control ${danger ? 'call-leave' : ''}`} aria-pressed={on} title={label} {...rest}><Icon name={icon} size={20} /><span>{label}</span></button>
  );
}

/** Tiempo que llevas en la llamada. */
export function CallTimer({ since }: { since: number | null }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  if (!since) return null;
  return <time className="call-timer" title="Tiempo en la llamada" aria-label="Tiempo en la llamada">{callTime(now - since)}</time>;
}

export const statusText = (call: Call) =>
  call.status === 'connecting' ? 'Conectando…' : call.status === 'reconnecting' ? 'Reconectando…' : call.status === 'disconnected' ? 'Sin conexión' : null;

const micLabel = (call: Call) => (call.micOn ? 'Silenciar micrófono' : 'Activar micrófono');

function MediaControls({ call }: { call: Call }) {
  const ready = call.status === 'connected';
  return (
    <>
      {call.canSpeak && <Control icon={call.micOn ? 'mic' : 'mic_off'} label="Micrófono" on={call.micOn} aria-label={micLabel(call)} disabled={!ready || call.busy} onClick={call.toggleMic} />}
      {call.canStream && <Control icon={call.cameraOn ? 'videocam' : 'videocam_off'} label="Cámara" on={call.cameraOn} aria-label={call.cameraOn ? 'Apagar cámara' : 'Encender cámara'} disabled={!ready || call.busy} onClick={call.toggleCamera} />}
      {call.canStream && canShareScreen && (
        <span className="split-control">
          <Control icon={call.screenOn ? 'stop_screen_share' : 'screen_share'} label={call.screenOn ? 'Dejar de compartir' : 'Compartir pantalla'} on={call.screenOn} disabled={!ready || call.busy} onClick={call.toggleScreen} />
          <QualityMenu sharing={call.screenOn} onDirect={() => call.startDirect()} canStartDirect={ready && !call.busy && call.count === 2 && !call.screenOn && !call.direct} />
        </span>
      )}
    </>
  );
}

/** Calidad de la pantalla compartida, con el consumo a la vista. */
function QualityMenu({ sharing, canStartDirect, onDirect }: { sharing: boolean; canStartDirect: boolean; onDirect: () => void }) {
  const { settings, update } = useVoiceSettings();
  return (
    <Menu label="Calidad de la pantalla" icon="expand_more">
      <p className="menu-label">Calidad · máximo por espectador</p>
      {SCREEN_QUALITIES.map((q) => (
        <MenuItem key={q.id} checked={settings.screen === q.id} onClick={() => update({ screen: q.id })}>
          <span className="quality-item"><span>{q.label}{q.id === RECOMMENDED_QUALITY && <em>Recomendada</em>}</span><small>{gb.format(gbPerHour(q.bitrate))} GB/h</small></span>
        </MenuItem>
      ))}
      {sharing && <p className="menu-note">Se aplicará cuando vuelvas a compartir.</p>}
      <hr />
      {canStartDirect && <MenuItem icon="screen_share" onClick={onDirect}>Compartir directo · solo vídeo</MenuItem>}
      <MenuItem icon="settings" onClick={() => openSettings('voice')}>Ajustes de voz y vídeo</MenuItem>
    </Menu>
  );
}

function ScreenRoute({ call }: { call: Call }) {
  if (!call.direct) return call.liveKitScreen ? <span className="hint">Pantalla por LiveKit</span> : null;
  if (call.direct.state === 'invited') return <span role="status" className="flex items-center gap-2">
    <span>Pantalla directa disponible</span>
    <button type="button" className="btn-primary btn-sm" onClick={call.acceptDirect}>Ver</button>
    <button type="button" className="btn-secondary btn-sm" onClick={call.stopDirect}>Rechazar</button>
  </span>;
  return <span role="status" className="hint">{call.direct.state === 'live' ? 'Pantalla directa' : call.direct.local ? 'Esperando al espectador…' : 'Conectando pantalla directa…'}</span>;
}

function CallBar({ extras, call, destination, onLeave }: { extras: Extras; call: Call; destination: CallDestination; onLeave: () => void }) {
  const path = roomPath(destination);
  const status = statusText(call);
  return (
    <section className="call-bar" aria-label={`Llamada en ${destination.name}`} data-status={call.status}>
      <Link to={path} className="call-info">
        <span className="live-dot" />
        <strong><span className="hide-sm">Voz · </span>{destination.name}</strong>
        <CallTimer since={call.startedAt} />
        <span className="call-meta hide-sm">{plural(call.count, 'persona', 'personas')}</span>
        <span className="call-talker" role="status">{status ?? (call.ptt && call.talking ? 'Hablas tú' : call.talkerName) ?? ''}</span>
      </Link>
      {call.error && <span className="call-error" role="alert">{call.error}</span>}
      <div className="call-controls">
        <ScreenRoute call={call} />
        {call.status === 'disconnected' ? <button className="btn-primary" onClick={call.retry}><Icon name="sync" size={18} />Volver a conectar</button> : <><MediaControls call={call} /><ExtraControls extras={extras} disabled={call.status !== 'connected'} /></>}
        {call.blockedAudio && <Control icon="volume_up" label="Activar sonido" onClick={call.startAudio} />}
        <Link to={path} className="call-control call-open"><Icon name="arrow_outward" size={20} /><span>Abrir sala</span></Link>
        <Control icon="call_end" label="Salir" danger onClick={onLeave} />
      </div>
    </section>
  );
}

function CallRoom({ extras, call, destination, onLeave }: { extras: Extras; call: Call; destination: CallDestination; onLeave: () => void }) {
  const [focused, setFocused] = useState<string | null>(null);
  const settings = useVoiceSettings((s) => s.settings);
  // Lo elegido a mano manda; si no, la primera pantalla compartida.
  const main = call.tiles.find((t) => t.key === focused) ?? call.tiles.find((t) => t.screen);
  const rest = call.tiles.filter((t) => t !== main);
  const status = statusText(call);

  return (
    <main className="call-room" aria-label={`Sala ${destination.name}`}>
      <header className="call-head">
        <Link to={`/channels/${destination.serverId}`} className="back-link"><Icon name="arrow_back" size={18} />Volver a {destination.serverName}</Link>
        <div><h1>{destination.name}<span className="hide-sm"> · {destination.serverName}</span></h1>
          {status ? <span className="tag" role="status"><Icon name="sync" size={14} className={call.status === 'disconnected' ? '' : 'spin'} />{status}</span> : <span className="tag tag-accent"><Icon name="graphic_eq" size={14} />En vivo</span>}
          <CallTimer since={call.startedAt} />
          {destination.preview && <span className="tag">Demostración, sin llamada</span>}</div>
      </header>
      {call.status === 'disconnected' ? (
        <div className="empty-state" role="alert"><span className="empty-icon empty-icon-danger"><Icon name="wifi_off" size={24} /></span><h2>Has perdido la conexión</h2><p>{call.error || 'Vuelve a conectar para seguir en la sala.'}</p><button className="btn-primary" onClick={call.retry}><Icon name="sync" size={18} />Volver a conectar</button></div>
      ) : (
        <div className="call-body">
          <div className="call-stage" data-focus={main ? true : undefined}>
            {main && <CallTile key={main.key} tile={main} main mirror={settings.mirrorCamera} onToggle={() => setFocused(null)} canRestore={focused === main.key} />}
            <div className="call-tiles" data-count={Math.min(rest.length, 9)}>
              {rest.map((t) => <CallTile key={t.key} tile={t} mirror={settings.mirrorCamera} onToggle={() => setFocused(t.key)} />)}
            </div>
          </div>
          <details className="call-people" open={window.matchMedia('(min-width: 1100px)').matches}>
            <summary><h2>Personas</h2><span>{call.count} en la sala</span><Icon name="expand_more" className="details-arrow" /></summary>
            <ul>
              {call.people.map((p) => (
                <li key={p.id} data-speaking={p.speaking || undefined}>
                  <span className="person-name"><Avatar user={p.user} size={28} /><span className="truncate">{p.name}</span><Icon name={p.micMuted ? 'mic_off' : 'mic'} size={18} className={p.speaking ? 'text-accent' : ''} /></span>
                  <label><Icon name="volume_up" size={16} /><input type="range" min="0" max="100" value={call.volumes[p.id] ?? 100} aria-label={`Volumen de ${p.name}`} onChange={(e) => call.setVolume(p.id, Number(e.target.value))} /></label>
                </li>
              ))}
              {!call.people.length && <li className="hint">De momento solo estás tú. Comparte la comunidad para que entre alguien más.</li>}
            </ul>
          </details>
        </div>
      )}
      <footer className="call-foot">
        {call.error && call.status !== 'disconnected' && <p className="field-error" role="alert"><Icon name="error" size={16} />{call.error}</p>}
        {!call.canSpeak && call.status === 'connected' && <p className="hint">Puedes escuchar. Tu rol no permite usar el micrófono.</p>}
        {call.ptt && call.micOn && <p className="hint" data-talking={call.talking || undefined}>{call.talking ? 'Te están oyendo' : `Mantén pulsado ${keyLabel(settings.pttKey)} para hablar`}</p>}
        <div className="call-controls">
          <ScreenRoute call={call} />
          <MediaControls call={call} />
          <ExtraControls extras={extras} disabled={call.status !== 'connected'} />
          <Control icon={call.deafened ? 'volume_off' : 'volume_up'} label={call.deafened ? 'Oír audio' : 'Silenciar audio'} on={call.deafened} disabled={call.status !== 'connected'} onClick={call.toggleDeafen} />
          {call.blockedAudio && <Control icon="volume_up" label="Activar sonido" onClick={call.startAudio} />}
          <Control icon="call_end" label="Salir" danger onClick={onLeave} />
        </div>
      </footer>
    </main>
  );
}

function CallTile({ tile, main = false, mirror, onToggle, canRestore = false }: { tile: Tile; main?: boolean; mirror: boolean; onToggle: () => void; canRestore?: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const fullscreen = () => void ref.current?.requestFullscreen?.().catch(() => {});
  return (
    <figure ref={ref} className="call-tile" data-main={main || undefined} data-speaking={tile.speaking || undefined} data-screen={tile.screen || undefined}>
      {tile.track ? <Video track={tile.track} mirror={mirror && tile.me && !tile.screen} /> : tile.stream ? <DirectVideo stream={tile.stream} /> : <span className="tile-avatar"><Avatar user={tile.user} size={main ? 96 : 56} /></span>}
      <figcaption><Icon name={tile.screen ? 'screen_share' : tile.micMuted ? 'mic_off' : 'mic'} size={16} className={tile.speaking ? 'text-accent' : ''} /><span className="truncate">{tile.label}</span></figcaption>
      <span className="tile-actions">
        {main && (tile.track || tile.stream) && <button className="icon-button" aria-label={`Ver ${tile.label} a pantalla completa`} title="Pantalla completa" onClick={fullscreen}><Icon name="open_in_full" size={18} /></button>}
        {main ? canRestore && <button className="icon-button" aria-label="Volver a la cuadrícula" title="Volver a la cuadrícula" onClick={onToggle}><Icon name="close_fullscreen" size={18} /></button>
          : (tile.track || tile.stream) && <button className="icon-button" aria-label={`Ampliar ${tile.label}`} title="Ampliar" onClick={onToggle}><Icon name="open_in_full" size={18} /></button>}
      </span>
    </figure>
  );
}

export function Video({ track, mirror }: { track: Track; mirror: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    track.attach(el);
    return () => { track.detach(el); };
  }, [track]);
  return <video ref={ref} autoPlay playsInline muted data-mirror={mirror || undefined} />;
}

export function DirectVideo({ stream }: { stream: MediaStream }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream;
    return () => { el.srcObject = null; };
  }, [stream]);
  return <video ref={ref} autoPlay playsInline muted />;
}
