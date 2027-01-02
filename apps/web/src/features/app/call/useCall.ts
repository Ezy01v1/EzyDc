import type { MemberDto, Page, UserPublic } from '@ezydc/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ConnectionState, type LocalTrackPublication, Room, RoomEvent, Track, type TrackPublication, VideoPresets } from 'livekit-client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../../lib/api';
import { desktop } from '../../../lib/desktop';
import { displayName } from '../../../lib/format';
import { isTyping, MicPipeline, micCaptureKey } from '../../../lib/mic';
import { loadVolumes, type PersonVolume, saveVolume } from '../../../lib/personal';
import { qk } from '../../../lib/queryClient';
import { playSound } from '../../../lib/sounds';
import { useAuth } from '../../../stores/auth';
import { type CallDestination, useCallStore } from '../../../stores/call';
import { errorText } from '../../../stores/ui';
import { screenQuality, useVoiceSettings } from '../../../stores/voiceSettings';
import { DirectScreen, type DirectView } from './directScreen';
import { mediaError } from './useDevices';
import { applyVolume } from './volumes';

export type CallStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';
interface Person { id: string; micMuted: boolean; screenAudio?: boolean }
export interface Tile { key: string; userId: string; screenAudio?: boolean; user: UserPublic | null; label: string; track?: Track; stream?: MediaStream; screen: boolean; me: boolean; speaking: boolean; micMuted: boolean }

interface Grant { url: string; token: string; canSpeak: boolean; canStream: boolean }

/** Una llamada: conexión, micrófono, cámara, pantalla y audio recibido. */
export function useCall({ channelId, serverId, preview = false, peer, mic: micAtJoin }: CallDestination) {
  const qc = useQueryClient();
  const me = useAuth((s) => s.user);
  const settings = useVoiceSettings((s) => s.settings);
  const latest = useRef(settings);
  latest.current = settings;
  const roomRef = useRef<Room | null>(null);
  const directRef = useRef<DirectScreen | null>(null);
  const [direct, setDirect] = useState<DirectView | null>(null);
  const mic = useRef<MicPipeline | null>(null);
  const audioRef = useRef<HTMLDivElement>(null);
  const deafenedRef = useRef(false);

  const [status, setStatus] = useState<CallStatus>(preview ? 'connected' : 'connecting');
  /** Momento en que entraste; una reconexión no lo reinicia. */
  const [startedAt, setStartedAt] = useState<number | null>(preview ? Date.now() : null);
  const [grants, setGrants] = useState({ canSpeak: preview, canStream: preview });
  const [people, setPeople] = useState<Person[]>([]);
  const [speaking, setSpeaking] = useState<string[]>([]);
  const [videos, setVideos] = useState<Map<string, Track>>(new Map());
  const [micOn, setMicOn] = useState(false);
  const [micUsed, setMicUsed] = useState(false);
  useEffect(() => { if (micOn) setMicUsed(true); }, [micOn]);
  const [talking, setTalking] = useState(false); // tecla de pulsar para hablar
  const [cameraOn, setCameraOn] = useState(false);
  const [screenOn, setScreenOn] = useState(false);
  const [screenSound, setScreenSound] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [volumes, setVolumes] = useState<Record<string, PersonVolume>>(loadVolumes);
  const volumesRef = useRef(volumes);
  const [blockedAudio, setBlockedAudio] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** Programa de Windows: ventana abierta para elegir qué compartir. */
  const [pickingDirect, setPickingDirect] = useState(false);
  const [picking, setPicking] = useState<((choice: { id: string; audio: boolean } | null) => void) | null>(null);

  const { data: members } = useQuery({ queryKey: qk.members(serverId), queryFn: () => api<Page<MemberDto>>(`/servers/${serverId}/members?limit=1000`), staleTime: 60_000, enabled: !peer });
  const names = useMemo(() => new Map((peer ? [peer] : (members?.items ?? []).map((m) => m.user)).map((u) => [u.id, u])), [members, peer]);
  const startMuted = micAtJoin === undefined ? settings.joinMuted : !micAtJoin;

  const isCurrent = (room: Room) => roomRef.current === room;

  function applyVolumes(room: Room) {
    for (const p of room.remoteParticipants.values()) applyVolume(p, volumesRef.current, latest.current.outputVolume);
  }

  async function join() {
    if (roomRef.current || preview) return;
    setError('');
    setStatus('connecting');
    const s = latest.current;
    const room = new Room({
      adaptiveStream: { pauseVideoInBackground: false },
      dynacast: true,
      ...(s.outputId ? { audioOutput: { deviceId: s.outputId } } : {}),
    });
    roomRef.current = room;
    const directScreen = new DirectScreen(room, (value) => { if (isCurrent(room)) setDirect(value); }, setError);
    directRef.current = directScreen;

    const sync = (excluded?: string) => {
      if (!isCurrent(room)) return;
      const local = room.localParticipant;
      setCameraOn(local.isCameraEnabled);
      setScreenOn(local.isScreenShareEnabled);
      const sound = local.getTrackPublication(Track.Source.ScreenShareAudio);
      setScreenSound(!!sound && sound.trackSid !== excluded);
      setPeople(Array.from(room.remoteParticipants.values(), (p) => {
        const audio = p.getTrackPublication(Track.Source.ScreenShareAudio);
        return { id: p.identity, micMuted: !p.isMicrophoneEnabled, screenAudio: !!audio && audio.trackSid !== excluded };
      }));
      const next = new Map<string, Track>();
      for (const p of [local, ...room.remoteParticipants.values()])
        for (const pub of p.videoTrackPublications.values())
          if (pub.trackSid !== excluded && !pub.isMuted && pub.track) next.set(`${p.identity}:${pub.source}`, pub.track);
      setVideos(next);
    };
    const refreshRooms = () => void qc.invalidateQueries({ queryKey: ['voice-occupants', serverId] });
    const shareSound = (pub: TrackPublication, on: boolean) => { if (isCurrent(room) && pub.source === Track.Source.ScreenShare) playSound(on ? 'screenOn' : 'screenOff'); };
    const drop = (pub: TrackPublication) => sync(pub.trackSid);
    room
      .on(RoomEvent.ParticipantConnected, () => { if (isCurrent(room)) playSound('join'); sync(); applyVolumes(room); refreshRooms(); })
      .on(RoomEvent.ParticipantDisconnected, () => { if (isCurrent(room)) playSound('leave'); sync(); refreshRooms(); })
      .on(RoomEvent.ActiveSpeakersChanged, (list) => { if (isCurrent(room)) setSpeaking(list.map((p) => p.identity)); })
      .on(RoomEvent.LocalTrackPublished, (pub) => { shareSound(pub, true); sync(); })
      .on(RoomEvent.LocalTrackUnpublished, (pub: LocalTrackPublication) => { shareSound(pub, false); drop(pub); })
      .on(RoomEvent.TrackPublished, (pub) => { shareSound(pub, true); sync(); })
      .on(RoomEvent.TrackUnpublished, (pub) => { shareSound(pub, false); drop(pub); })
      .on(RoomEvent.TrackMuted, () => sync())
      .on(RoomEvent.TrackUnmuted, () => sync())
      .on(RoomEvent.Reconnecting, () => { if (isCurrent(room)) setStatus('reconnecting'); })
      .on(RoomEvent.Reconnected, () => { if (isCurrent(room)) { setStatus('connected'); sync(); applyVolumes(room); } })
      .on(RoomEvent.TrackSubscribed, (track) => {
        if (!isCurrent(room)) return;
        if (track.kind === Track.Kind.Audio) {
          const el = track.attach();
          el.muted = deafenedRef.current;
          audioRef.current?.append(el);
          applyVolumes(room);
        }
        sync();
      })
      .on(RoomEvent.TrackUnsubscribed, (track, pub) => {
        if (track.kind === Track.Kind.Audio) track.detach().forEach((el) => el.remove());
        drop(pub);
      })
      .on(RoomEvent.AudioPlaybackStatusChanged, () => { if (isCurrent(room)) setBlockedAudio(!room.canPlaybackAudio); })
      .on(RoomEvent.Disconnected, () => {
        if (!isCurrent(room)) return;
        directScreen.dispose();
        directRef.current = null;
        roomRef.current = null;
        setDirect(null);
        closeMic();
        audioRef.current?.replaceChildren();
        setVideos(new Map());
        setPeople([]);
        setSpeaking([]);
        setCameraOn(false);
        setScreenOn(false);
        setStatus('disconnected');
        refreshRooms();
      });

    try {
      const grant = await api<Grant>(`/voice/${channelId}/token`, { method: 'POST' });
      if (!isCurrent(room)) return;
      await room.connect(grant.url, grant.token);
      if (!isCurrent(room)) { await room.disconnect(); return; }
      setGrants({ canSpeak: grant.canSpeak, canStream: grant.canStream });
      setBlockedAudio(!room.canPlaybackAudio);
      setStatus('connected');
      setStartedAt((t) => t ?? Date.now());
      playSound('join');
      sync();
      applyVolumes(room);
      refreshRooms();
      if (grant.canSpeak && !(micAtJoin === undefined ? latest.current.joinMuted : !micAtJoin)) await openMic(room).catch((e) => setError(mediaError(e, 'micrófono')));
      if (grant.canStream && !peer && !latest.current.joinCameraOff && isCurrent(room)) await setCamera(room, true).catch((e) => setError(mediaError(e, 'cámara')));
    } catch (e) {
      directScreen.dispose();
      if (isCurrent(room)) {
        directRef.current = null;
        roomRef.current = null;
        setError(errorText(e, 'No se pudo conectar a la sala'));
        setStatus('disconnected');
      }
      await room.disconnect();
    }
  }

  function closeMic() {
    const p = mic.current;
    mic.current = null;
    p?.close();
    setMicOn(false);
    setTalking(false);
  }

  async function openMic(room: Room) {
    const p = await MicPipeline.open(latest.current);
    if (!isCurrent(room)) return p.close();
    mic.current?.close();
    mic.current = p;
    p.setSilenced(useCallStore.getState().micTests > 0);
    try {
      await room.localParticipant.publishTrack(p.track, { source: Track.Source.Microphone });
      setMicOn(true);
    } catch (e) {
      if (mic.current === p) mic.current = null;
      p.close();
      throw e;
    }
  }

  async function stopMic(room: Room) {
    const p = mic.current;
    if (p) await room.localParticipant.unpublishTrack(p.track, true).catch(() => {});
    closeMic();
  }

  const setCamera = (room: Room, on: boolean) =>
    room.localParticipant.setCameraEnabled(on, { resolution: VideoPresets.h720.resolution, ...(latest.current.cameraId ? { deviceId: latest.current.cameraId } : {}) });

  /** Una acción a la vez; el error se muestra junto a los controles. */
  async function act(fn: (room: Room) => Promise<unknown>, onError: (e: unknown) => string) {
    const room = roomRef.current;
    if (!room || busy) return;
    setBusy(true);
    setError('');
    try { await fn(room); } catch (e) { if (isCurrent(room)) setError(onError(e)); } finally { setBusy(false); }
  }

  const toggleMic = () => (preview ? setMicOn((v) => !v) : void act((room) => (mic.current ? stopMic(room) : openMic(room)), (e) => mediaError(e, 'micrófono')));
  const toggleCamera = () => (preview ? setCameraOn((v) => !v) : void act((room) => setCamera(room, !room.localParticipant.isCameraEnabled), (e) => mediaError(e, 'cámara')));
  const startDirect = () => void act(async (room) => {
    const controller = directRef.current;
    const peer = [...room.remoteParticipants.keys()][0];
    if (!controller || !peer || room.remoteParticipants.size !== 1 || room.localParticipant.isScreenShareEnabled) throw new Error('La pantalla directa requiere un solo espectador.');
    if (desktop) {
      setPickingDirect(true);
      const choice = await new Promise<{ id: string; audio: boolean } | null>((resolve) => setPicking(() => resolve));
      setPicking(null);
      setPickingDirect(false);
      if (!choice || !isCurrent(room)) return;
      await desktop.chooseSource(choice.id, false);
    }
    const { screen, screenPriority } = latest.current;
    const q = screenQuality(screen);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: {
        width: { ideal: q.width, max: q.width }, height: { ideal: q.height, max: q.height },
        frameRate: { ideal: q.fps, max: q.fps },
      }, audio: false });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'NotAllowedError') return;
      throw e;
    }
    if (!isCurrent(room)) { stream.getTracks().forEach((t) => t.stop()); return; }
    stream.getVideoTracks().forEach((track) => { track.contentHint = screenPriority; });
    await controller.start(stream, peer, q.bitrate, q.fps, screenPriority);
  }, (e) => e instanceof Error ? e.message : 'No se pudo iniciar la pantalla directa');

  /** `withSound`: volver a compartir, ahora con sonido. */
  const toggleScreen = (withSound = false) => {
    if (direct?.local) { directRef.current?.stop(); return; }
    if (preview) return setScreenOn((v) => !v);
    void act(async (room) => {
      const { screen, screenPriority } = latest.current;
      let screenAudio = latest.current.screenAudio || withSound;
      if (withSound && room.localParticipant.isScreenShareEnabled) await room.localParticipant.setScreenShareEnabled(false);
      const q = screenQuality(screen);
      if (desktop && !room.localParticipant.isScreenShareEnabled) {
        const choice = await new Promise<{ id: string; audio: boolean } | null>((resolve) => setPicking(() => resolve));
        setPicking(null);
        if (!choice || !isCurrent(room)) return;
        await desktop.chooseSource(choice.id, choice.audio);
        screenAudio = choice.audio;
      }
      try {
        await room.localParticipant.setScreenShareEnabled(
          !room.localParticipant.isScreenShareEnabled,
          // Sin el propio audio de la llamada: si no, los demás se oirían a sí mismos.
          { audio: screenAudio && { restrictOwnAudio: true }, contentHint: screenPriority, resolution: { width: q.width, height: q.height, frameRate: q.fps } },
          { screenShareEncoding: { maxBitrate: q.bitrate, maxFramerate: q.fps }, degradationPreference: screenPriority === 'motion' ? 'maintain-framerate' : 'maintain-resolution' },
        );
      } catch (e) {
        // Cerrar el selector del navegador no es un error.
        if (!(e instanceof DOMException && e.name === 'NotAllowedError')) throw e;
      }
    }, () => 'No se pudo compartir la pantalla.');
  };

  function toggleDeafen() {
    const next = !deafenedRef.current;
    deafenedRef.current = next;
    setDeafened(next);
    audioRef.current?.querySelectorAll('audio').forEach((el) => { el.muted = next; });
  }
  function setVolume(id: string, kind: keyof PersonVolume, value: number) {
    volumesRef.current = { ...volumesRef.current, [id]: { ...volumesRef.current[id], [kind]: value } };
    setVolumes(volumesRef.current);
    saveVolume(id, volumesRef.current[id]!);
    if (roomRef.current) applyVolumes(roomRef.current);
  }

  // Conexión: microtarea para que el doble montaje de StrictMode no abra dos salas.
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => { if (!cancelled) void join(); });
    return () => {
      cancelled = true;
      const room = roomRef.current;
      roomRef.current = null;
      directRef.current?.dispose();
      directRef.current = null;
      mic.current?.close();
      mic.current = null;
      if (room?.state === ConnectionState.Connected) playSound('leave');
      void room?.disconnect();
    };
  }, []);

  // Cambios de ajustes en plena llamada.
  const captureKey = micCaptureKey(settings);
  const firstCapture = useRef(captureKey);
  useEffect(() => {
    if (firstCapture.current === captureKey) return;
    firstCapture.current = captureKey;
    const room = roomRef.current;
    if (room && mic.current) void stopMic(room).then(() => openMic(room)).catch((e) => setError(mediaError(e, 'micrófono')));
  }, [captureKey]);
  useEffect(() => {
    mic.current?.configure(settings);
    if (roomRef.current) applyVolumes(roomRef.current);
  }, [settings]);
  useEffect(() => { void roomRef.current?.switchActiveDevice('audiooutput', settings.outputId || 'default').catch(() => {}); }, [settings.outputId]);
  useEffect(() => { if (roomRef.current?.localParticipant.isCameraEnabled && settings.cameraId) void roomRef.current.switchActiveDevice('videoinput', settings.cameraId).catch(() => {}); }, [settings.cameraId]);

  // La prueba de micrófono es privada.
  const micTesting = useCallStore((s) => s.micTests > 0);
  useEffect(() => mic.current?.setSilenced(micTesting), [micTesting]);

  // Pulsar para hablar.
  const ptt = settings.mode === 'ptt';
  useEffect(() => {
    if (!ptt || !micOn) return;
    const hold = (on: boolean) => { mic.current?.setHeld(on); setTalking(on); };
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== settings.pttKey) return;
      if (e.type === 'keyup') { hold(false); return; }
      if (isTyping(e.target)) return;
      e.preventDefault(); // la barra espaciadora no debe pulsar botones ni hacer scroll
      if (!e.repeat) hold(true);
    };
    const release = () => hold(false);
    let off: (() => void) | undefined;
    let active = true;
    if (settings.backgroundPtt && desktop?.setPtt && desktop.onPtt && status === 'connected') {
      off = desktop.onPtt((held) => { if (!document.hasFocus() || !held) hold(held); });
      void desktop.setPtt(settings.pttKey).catch(() => false).then((ready) => {
        if (active && !ready) setError('No se pudo usar esta tecla en segundo plano. Sigue disponible con ezyDC en primer plano.');
      });
    }
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    window.addEventListener('blur', release);
    return () => {
      active = false;
      if (off) {
        off();
        void desktop?.setPtt?.(null).catch(() => {});
      }
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', release);
      release();
    };
  }, [ptt, micOn, settings.pttKey, settings.backgroundPtt, status]);

  const shown: Person[] = preview ? [...names.keys()].filter((id) => id !== me?.id).slice(0, 3).map((id, i) => ({ id, micMuted: i > 0, screenAudio: i === 0 })) : people;
  const speakers = preview ? shown.slice(0, 1).map((p) => p.id) : speaking;
  const nameOf = (id: string) => (names.has(id) ? displayName(names.get(id)!) : 'Participante');
  const everyone: Person[] = [{ id: me?.id ?? 'yo', micMuted: !micOn }, ...shown];
  const tiles: Tile[] = everyone.flatMap(({ id, micMuted, screenAudio }) => {
    const mine = id === me?.id;
    const base = { userId: id, user: mine ? me : (names.get(id) ?? null), me: mine, speaking: speakers.includes(id), micMuted };
    const label = mine ? 'Tú' : nameOf(id);
    const screenKey = `${id}:${Track.Source.ScreenShare}`;
    const list: Tile[] = [{ ...base, key: `${id}:${Track.Source.Camera}`, label, track: videos.get(`${id}:${Track.Source.Camera}`), screen: false }];
    const stream = direct?.local === mine && (mine || direct.peerId === id) ? direct.stream : undefined;
    if (videos.has(screenKey)) list.push({ ...base, key: screenKey, label: mine ? 'Tu pantalla' : `Pantalla de ${label}`, track: videos.get(screenKey), screen: true, screenAudio, speaking: false });
    if (stream) list.push({ ...base, key: `${screenKey}:direct`, label: mine ? "Tu pantalla directa" : `Pantalla directa de ${label}`, stream, screen: true, speaking: false });
    return list;
  });
  const talker = speakers.find((id) => id !== me?.id) ?? speakers[0];

  return {
    status, startedAt, ...grants, tiles, busy, error, audioRef,
    people: shown.map((p) => ({ ...p, name: nameOf(p.id), user: names.get(p.id) ?? null, speaking: speakers.includes(p.id) })),
    count: shown.length + 1,
    talkerName: talker ? (talker === me?.id ? 'Hablas tú' : `Habla ${nameOf(talker)}`) : null,
    micOn, mutedOnEntry: status === 'connected' && grants.canSpeak && startMuted && !micOn && !micUsed, micTesting, talking, ptt, cameraOn, screenOn: screenOn || !!direct?.local, liveKitScreen: screenOn, screenSound, direct, deafened, volumes, blockedAudio, picking, pickingDirect,
    toggleMic, toggleCamera, toggleScreen: () => toggleScreen(),
    shareWithSound: () => { useVoiceSettings.getState().update({ screenAudio: true }); toggleScreen(true); }, toggleDeafen, setVolume,
    startDirect, acceptDirect: () => void directRef.current?.accept(), stopDirect: () => directRef.current?.stop(),
    startAudio: () => void roomRef.current?.startAudio().catch(() => setError('No se pudo activar el sonido')),
    retry: () => void join(),
    isLive: preview || roomRef.current?.state === ConnectionState.Connected,
  };
}
export type Call = ReturnType<typeof useCall>;
