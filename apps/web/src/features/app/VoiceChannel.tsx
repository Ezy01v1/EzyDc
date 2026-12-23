import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Room, RoomEvent, Track, type TrackPublication } from 'livekit-client';
import { Avatar } from '../../components/Avatar';
import { useAuth } from '../../stores/auth';
import type { UserPublic } from '@ezydc/shared';
import { api } from '../../lib/api';

export default function VoiceChannel({ id, name, href, compact, names, onLeave, preview = false }: {
  id: string; name: string; href: string; compact: boolean; names: ReadonlyMap<string, UserPublic>; onLeave: () => void; preview?: boolean;
}) {
  const me = useAuth((state) => state.user);
  const current = useRef<Room | null>(null);
  const audio = useRef<HTMLDivElement>(null);
  const [videos, setVideos] = useState<Map<string, Track>>(new Map());
  const [focused, setFocused] = useState<string | null>(null);
  const audioMuted = useRef(false);
  const [connected, setConnected] = useState(preview);
  const [canSpeak, setCanSpeak] = useState(preview);
  const [canStream, setCanStream] = useState(preview);
  const [camera, setCamera] = useState(false);
  const [screen, setScreen] = useState(false);
  const [mic, setMic] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [blockedAudio, setBlockedAudio] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [people, setPeople] = useState<{ id: string; speaking: boolean }[]>(() =>
    preview ? Array.from(names.keys(), (id) => ({ id, speaking: false })) : []);
  const [volumes, setVolumes] = useState<Record<string, number>>({});

  useEffect(() => {
    if (preview) return;
    let cancelled = false;
    queueMicrotask(() => { if (!cancelled) void join(); });
    return () => {
      cancelled = true;
      const room = current.current;
      current.current = null;
      if (room) void room.disconnect();
    };
  }, [preview]);

  async function join() {
    if (current.current) return;
    setError('');
    setBusy(true);
    const room = new Room();
    current.current = room;
    audioMuted.current = false;
    setDeafened(false);
    setVolumes({});
    setFocused(null);
    setVideos(new Map());
    const updatePeople = () => {
      if (current.current !== room) return;
      setPeople(Array.from(room.remoteParticipants.values(), (person) => ({
        id: person.identity,
        speaking: person.isSpeaking,
      })));
    };
    room.on(RoomEvent.ParticipantConnected, updatePeople);
    room.on(RoomEvent.ParticipantDisconnected, updatePeople);
    room.on(RoomEvent.ActiveSpeakersChanged, updatePeople);
    function syncVideo(excludedSid?: string) {
      if (current.current !== room) return;
      setCamera(room.localParticipant.isCameraEnabled);
      setScreen(room.localParticipant.isScreenShareEnabled);
      const next = new Map<string, Track>();
      for (const person of [room.localParticipant, ...room.remoteParticipants.values()]) {
        for (const publication of person.videoTrackPublications.values()) {
          if (publication.trackSid !== excludedSid && !publication.isMuted && publication.track) {
            next.set(person.identity + ':' + publication.source, publication.track);
          }
        }
      }
      setVideos(next);
      setFocused((key) => key && next.has(key) ? key : null);
    }
    const removeVideo = (pub: TrackPublication) => syncVideo(pub.trackSid);
    room.on(RoomEvent.LocalTrackPublished, () => syncVideo());
    room.on(RoomEvent.LocalTrackUnpublished, removeVideo);
    room.on(RoomEvent.TrackUnpublished, removeVideo);
    room.on(RoomEvent.TrackMuted, removeVideo);
    room.on(RoomEvent.TrackUnmuted, () => syncVideo());
    room.on(RoomEvent.ParticipantDisconnected, () => syncVideo());
    room.on(RoomEvent.Reconnected, () => { updatePeople(); syncVideo(); });
    room.on(RoomEvent.TrackSubscribed, (track) => {
      if (current.current !== room) return;
      if (track.kind === Track.Kind.Audio) {
        const element = track.attach();
        element.muted = audioMuted.current;
        audio.current?.append(element);
      } else if (track.kind === Track.Kind.Video) {
        syncVideo();
      }
    });
    room.on(RoomEvent.TrackUnsubscribed, (track, publication) => {
      if (track.kind === Track.Kind.Video) removeVideo(publication);
      else track.detach().forEach((element) => element.remove());
    });
    room.on(RoomEvent.AudioPlaybackStatusChanged, () => {
      if (current.current === room) setBlockedAudio(!room.canPlaybackAudio);
    });
    room.on(RoomEvent.Disconnected, () => {
      if (current.current !== room) return;
      current.current = null;
      audio.current?.replaceChildren();
      setVideos(new Map());
      setFocused(null);
      setConnected(false);
      setMic(false);
      setCamera(false);
      setScreen(false);
      setPeople([]);
    });
    try {
      const grant = await api<{ url: string; token: string; canSpeak: boolean; canStream: boolean }>(`/voice/${id}/token`, { method: 'POST' });
      if (current.current !== room) return;
      await room.connect(grant.url, grant.token);
      if (current.current !== room) { await room.disconnect(); return; }
      setCanSpeak(grant.canSpeak);
      setCanStream(grant.canStream);
      setBlockedAudio(!room.canPlaybackAudio);
      setConnected(true);
      updatePeople();
      syncVideo();
    } catch (err) {
      if (current.current === room) setError(err instanceof Error ? err.message : 'No se pudo conectar al canal');
      await room.disconnect();
      if (current.current === room) current.current = null;
    } finally { setBusy(false); }
  }

  function updateVolume(id: string, volume: number) {
    setVolumes((previous) => ({ ...previous, [id]: volume }));
    current.current?.remoteParticipants.get(id)?.setVolume(volume / 100);
  }

  async function toggleVideo(source: 'camera' | 'screen') {
    const room = current.current;
    if (!room || !canStream) return;
    setBusy(true);
    setError('');
    try {
      const participant = room.localParticipant;
      if (source === 'camera') await participant.setCameraEnabled(!participant.isCameraEnabled);
      else await participant.setScreenShareEnabled(!participant.isScreenShareEnabled, { audio: false });
      if (current.current === room) {
        setCamera(participant.isCameraEnabled);
        setScreen(participant.isScreenShareEnabled);
      }
    } catch {
      if (current.current === room) setError(source === 'camera' ? 'No se pudo cambiar la cámara.' : 'No se pudo compartir la pantalla.');
    } finally {
      setBusy(false);
    }
  }

  function toggleAudio() {
    const next = !deafened;
    audioMuted.current = next;
    setDeafened(next);
    audio.current?.querySelectorAll('audio').forEach((element) => { element.muted = next; });
  }

  async function toggleMic() {
    if (preview) { setMic((value) => !value); return; }
    const room = current.current;
    if (!room) return;
    setBusy(true);
    setError('');
    try {
      await room.localParticipant.setMicrophoneEnabled(!mic);
      if (current.current === room) setMic(room.localParticipant.isMicrophoneEnabled);
    } catch { setError('No se pudo cambiar el estado del micrófono. Revisa el permiso del navegador.'); }
    finally { setBusy(false); }
  }

  const tiles = [
    ...(me ? [{ id: me.id, user: me, label: 'Tú' }] : []),
    ...people.map(({ id }, index) => {
      const user = names.get(id) ?? null;
      return { id, user, label: user?.displayName ?? user?.username ?? 'Participante ' + (index + 1) };
    }),
  ].flatMap(({ id, user, label }) => {
    const cameraKey = id + ':' + Track.Source.Camera;
    const screenKey = id + ':' + Track.Source.ScreenShare;
    return [
      { key: cameraKey, user, label, track: videos.get(cameraKey) },
      ...(videos.has(screenKey) ? [{ key: screenKey, user, label: 'Pantalla · ' + label, track: videos.get(screenKey) }] : []),
    ];
  });

  return <section aria-label="Llamada" className={compact ? 'voice-dock voice-dock-compact' : 'voice-dock'}>
    <div className="w-full max-w-4xl space-y-4">
      <Link to={href} className="font-semibold">Voz · {name}</Link>
      {preview && <small className="text-fg-muted">Demostración · Sin llamada</small>}
      <p role="status" hidden={compact && connected}>{connected ? (mic ? 'Micrófono encendido' : 'Micrófono apagado') : busy ? 'Conectando…' : 'Sin conexión'}</p>
      <div className="flex flex-wrap justify-center gap-2">
        {connected ? <>
          {canSpeak && <button className="btn-ghost" disabled={busy} onClick={() => void toggleMic()}>{mic ? 'Silenciar micrófono' : 'Activar micrófono'}</button>}
          {!compact && canStream && <>
            <button className="btn-ghost" disabled={busy || preview} onClick={() => void toggleVideo('camera')}>{camera ? 'Apagar cámara' : 'Encender cámara'}</button>
            <button className="btn-ghost" disabled={busy || preview} onClick={() => void toggleVideo('screen')}>{screen ? 'Dejar de compartir' : 'Compartir pantalla'}</button>
          </>}
          {!compact && <button className="btn-ghost" aria-pressed={deafened} onClick={toggleAudio}>{deafened ? 'Restaurar audio recibido' : 'Silenciar audio recibido'}</button>}
          {blockedAudio && <button className="btn-ghost" onClick={() => void current.current?.startAudio().catch(() => setError('No se pudo iniciar el audio'))}>Activar sonido</button>}
        </> : !busy && <button className="btn-primary" onClick={() => void join()}>Volver a conectar</button>}
        <button className="btn-danger" onClick={onLeave}>Salir</button>
      </div>
      {connected && !canSpeak && <p>Puedes escuchar. Tu rol no permite usar el micrófono.</p>}
      {!compact && connected && people.length > 0 && <ul className="space-y-3 text-left" aria-label="Personas en voz">
        {people.map((person, index) => <li key={person.id}>
          <label className="flex flex-wrap items-center gap-2">
            <span>{names.get(person.id)?.displayName ?? names.get(person.id)?.username ?? 'Participante ' + (index + 1)}</span>
            {person.speaking && <span className="text-ok">Hablando</span>}
            <input type="range" min="0" max="100" value={volumes[person.id] ?? 100}
              aria-label={'Volumen de ' + (names.get(person.id)?.displayName ?? names.get(person.id)?.username ?? 'participante ' + (index + 1))}
              onChange={(event) => updateVolume(person.id, Number(event.target.value))} />
          </label>
        </li>)}
      </ul>}
      {error && <p role="alert" className="text-danger">{error}</p>}
      {!compact && connected && <div className={focused ? 'grid gap-3' : 'grid gap-3 sm:grid-cols-2'} aria-label="Vídeo de participantes">
        {tiles.filter((tile) => !focused || tile.key === focused).map(({ key, user, label, track }) =>
          <figure key={key} className="overflow-hidden rounded-lg bg-surface-2">
            {track ? <VideoTile track={track} /> : <div className="grid aspect-video place-content-center justify-items-center gap-2">
              <Avatar user={user} size={52} /><span className="text-xs text-fg-muted">Cámara apagada</span>
            </div>}
            <figcaption className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
              <span>{label}</span>
              <button className="btn-ghost" onClick={() => setFocused(focused ? null : key)}>{focused ? 'Volver a la cuadrícula' : 'Ampliar'}</button>
            </figcaption>
          </figure>)}
      </div>}
      <div ref={audio} hidden />
    </div>
  </section>;
}

function VideoTile({ track }: { track: Track }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    track.attach(element);
    return () => { track.detach(element); };
  }, [track]);
  return <video ref={ref} autoPlay playsInline muted className="aspect-video w-full bg-black object-contain" />;
}
