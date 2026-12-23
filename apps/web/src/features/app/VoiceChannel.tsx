import { useEffect, useRef, useState } from 'react';
import { Room, RoomEvent, Track } from 'livekit-client';
import { api } from '../../lib/api';

export default function VoiceChannel({ id, name, canConnect, names }: { id: string; name: string; canConnect: boolean; names: ReadonlyMap<string, string> }) {
  const current = useRef<Room | null>(null);
  const audio = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLDivElement>(null);
  const audioMuted = useRef(false);
  const [connected, setConnected] = useState(false);
  const [canSpeak, setCanSpeak] = useState(false);
  const [canStream, setCanStream] = useState(false);
  const [camera, setCamera] = useState(false);
  const [screen, setScreen] = useState(false);
  const [mic, setMic] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [blockedAudio, setBlockedAudio] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [people, setPeople] = useState<{ id: string; speaking: boolean }[]>([]);
  const [volumes, setVolumes] = useState<Record<string, number>>({});

  useEffect(() => () => {
    const room = current.current;
    current.current = null;
    if (room) void room.disconnect();
  }, []);

  async function join() {
    if (current.current) return;
    setError('');
    setBusy(true);
    const room = new Room();
    current.current = room;
    audioMuted.current = false;
    setDeafened(false);
    setVolumes({});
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
    function syncVideo() {
      if (current.current !== room) return;
      setCamera(room.localParticipant.isCameraEnabled);
      setScreen(room.localParticipant.isScreenShareEnabled);
    }
    room.on(RoomEvent.LocalTrackPublished, syncVideo);
    room.on(RoomEvent.LocalTrackUnpublished, syncVideo);
    room.on(RoomEvent.TrackMuted, syncVideo);
    room.on(RoomEvent.TrackUnmuted, syncVideo);
    room.on(RoomEvent.TrackSubscribed, (track) => {
      if (current.current !== room) return;
      const element = track.attach();
      if (track.kind === Track.Kind.Audio) {
        element.muted = audioMuted.current;
        audio.current?.append(element);
      } else if (track.kind === Track.Kind.Video) {
        element.className = 'aspect-video w-full rounded-lg bg-black object-contain';
        video.current?.append(element);
      }
    });
    room.on(RoomEvent.TrackUnsubscribed, (track) => track.detach().forEach((element) => element.remove()));
    room.on(RoomEvent.AudioPlaybackStatusChanged, () => {
      if (current.current === room) setBlockedAudio(!room.canPlaybackAudio);
    });
    room.on(RoomEvent.Disconnected, () => {
      if (current.current !== room) return;
      current.current = null;
      audio.current?.replaceChildren();
      video.current?.replaceChildren();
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

  return <section className="chat-panel grid place-items-center overflow-y-auto p-6 text-center">
    <div className="w-full max-w-4xl space-y-4">
      <h2 className="text-xl font-semibold">{name}</h2>
      <p role="status">{connected ? (mic ? 'Micrófono encendido' : 'Micrófono apagado') : busy ? 'Conectando…' : 'Canal de voz'}</p>
      <div className="flex flex-wrap justify-center gap-2">
        {connected ? <>
          {canSpeak && <button className="btn-ghost" disabled={busy} onClick={() => void toggleMic()}>{mic ? 'Silenciar micrófono' : 'Activar micrófono'}</button>}
          {canStream && <>
            <button className="btn-ghost" disabled={busy} onClick={() => void toggleVideo('camera')}>{camera ? 'Apagar cámara' : 'Encender cámara'}</button>
            <button className="btn-ghost" disabled={busy} onClick={() => void toggleVideo('screen')}>{screen ? 'Dejar de compartir' : 'Compartir pantalla'}</button>
          </>}
          <button className="btn-ghost" aria-pressed={deafened} onClick={toggleAudio}>{deafened ? 'Restaurar audio recibido' : 'Silenciar audio recibido'}</button>
          {blockedAudio && <button className="btn-ghost" onClick={() => void current.current?.startAudio().catch(() => setError('No se pudo iniciar el audio'))}>Activar sonido</button>}
          <button className="btn-danger" disabled={busy} onClick={() => void current.current?.disconnect()}>Salir</button>
        </> : <button className="btn-primary" disabled={!canConnect || busy} onClick={() => void join()}>Entrar al canal de voz</button>}
      </div>
      {!canConnect && <p>No tienes permiso para entrar a este canal.</p>}
      {connected && !canSpeak && <p>Puedes escuchar. Tu rol no permite usar el micrófono.</p>}
      {connected && people.length > 0 && <ul className="space-y-3 text-left" aria-label="Personas en voz">
        {people.map((person, index) => <li key={person.id}>
          <label className="flex flex-wrap items-center gap-2">
            <span>{names.get(person.id) ?? 'Participante ' + (index + 1)}</span>
            {person.speaking && <span className="text-ok">Hablando</span>}
            <input type="range" min="0" max="100" value={volumes[person.id] ?? 100}
              aria-label={'Volumen de ' + (names.get(person.id) ?? 'participante ' + (index + 1))}
              onChange={(event) => updateVolume(person.id, Number(event.target.value))} />
          </label>
        </li>)}
      </ul>}
      {error && <p role="alert" className="text-danger">{error}</p>}
      <div ref={video} className="grid gap-3 empty:hidden sm:grid-cols-2" aria-label="Vídeo de participantes" />
      <div ref={audio} hidden />
    </div>
  </section>;
}
