import { ConnectionState, type RemoteParticipant, type Room, RoomEvent, Track } from 'livekit-client';

const TOPIC = 'ezydc.screen.direct.v1';
const ICE_WAIT = 3000;
const INVITE_WAIT = 20_000;
const MAX_PACKET = 14_000;
type Signal = { id: string; type: 'offer' | 'answer'; sdp: string } | { id: string; type: 'stop' };
export type DirectView = { peerId: string; state: 'invited' | 'connecting' | 'live'; local: boolean; stream?: MediaStream };
type Session = {
  id: string;
  peerId: string;
  local: boolean;
  pc?: RTCPeerConnection;
  stream?: MediaStream;
  offer?: string;
  timer?: number;
};

function parse(raw: Uint8Array): Signal | null {
  if (raw.length > MAX_PACKET) return null;
  try {
    const value = JSON.parse(new TextDecoder().decode(raw));
    if (!value || typeof value.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(value.id)) return null;
    if (value.type === 'stop') return { id: value.id, type: 'stop' };
    if ((value.type === 'offer' || value.type === 'answer') && typeof value.sdp === 'string' && value.sdp.startsWith('v=0')) {
      return { id: value.id, type: value.type, sdp: value.sdp };
    }
  } catch { /* Descarta datos ajenos al protocolo. */ }
  return null;
}

async function gather(pc: RTCPeerConnection, description: RTCSessionDescriptionInit): Promise<string> {
  await pc.setLocalDescription(description);
  if (pc.iceGatheringState !== 'complete') await new Promise<void>((resolve) => {
    const finish = () => {
      window.clearTimeout(timer);
      pc.removeEventListener('icegatheringstatechange', change);
      resolve();
    };
    const change = () => { if (pc.iceGatheringState === 'complete') finish(); };
    const timer = window.setTimeout(finish, ICE_WAIT);
    pc.addEventListener('icegatheringstatechange', change);
  });
  return pc.localDescription?.sdp ?? '';
}

/** LiveKit entrega únicamente las señales. La pantalla viaja por una conexión WebRTC aparte. */
export class DirectScreen {
  private session: Session | undefined;
  private readonly room: Room;
  private readonly view: (value: DirectView | null) => void;
  private readonly notifyError: (message: string) => void;

  constructor(
    room: Room,
    view: (value: DirectView | null) => void,
    notifyError: (message: string) => void,
  ) {
    this.room = room;
    this.view = view;
    this.notifyError = notifyError;
    room.on(RoomEvent.DataReceived, this.receive);
    room.on(RoomEvent.ParticipantConnected, this.checkPeer);
    room.on(RoomEvent.ParticipantDisconnected, this.checkPeer);
    room.on(RoomEvent.ParticipantPermissionsChanged, this.checkPeer);
    room.on(RoomEvent.Reconnecting, this.stop);
    room.on(RoomEvent.Disconnected, this.stop);
  }

  private singlePeer(id: string): boolean {
    return this.room.state === ConnectionState.Connected && this.room.remoteParticipants.size === 1 && this.room.remoteParticipants.has(id);
  }

  private send(peerId: string, signal: Signal) {
    const payload = new TextEncoder().encode(JSON.stringify(signal));
    if (payload.length > MAX_PACKET) throw new Error('No se pudo iniciar la conexión directa');
    return this.room.localParticipant.publishData(payload, { reliable: true, topic: TOPIC, destinationIdentities: [peerId] });
  }

  private owns(s: Session): boolean { return this.session === s; }

  private show(s: Session, state: DirectView['state']) {
    if (this.session === s) this.view({ peerId: s.peerId, local: s.local, stream: s.stream, state });
  }

  private setSession(s: Session) {
    this.session = s;
    s.timer = window.setTimeout(() => {
      if (this.session !== s) return;
      this.stop();
      if (s.local) this.notifyError('La pantalla directa no conectó. Puedes compartir mediante LiveKit.');
    }, INVITE_WAIT);
  }

  private connection(s: Session): RTCPeerConnection {
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    s.pc = pc;
    pc.onconnectionstatechange = () => {
      if (this.session !== s) return;
      if (pc.connectionState === 'connected') {
        window.clearTimeout(s.timer);
        this.show(s, 'live');
      } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
        this.stop();
        this.notifyError('Se perdió la pantalla directa.');
      }
    };
    return pc;
  }

  async start(stream: MediaStream, peerId: string, bitrate: number, fps: number, priority: 'detail' | 'motion'): Promise<void> {
    const track = stream.getVideoTracks()[0];
    if (!track || !this.singlePeer(peerId) || this.session) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error('La pantalla directa requiere un solo espectador y una sesión libre.');
    }
    const s = { id: crypto.randomUUID(), peerId, local: true, stream };
    this.setSession(s);
    this.show(s, 'connecting');
    track.addEventListener('ended', this.stop, { once: true });
    try {
      const pc = this.connection(s);
      const sender = pc.addTransceiver(track, {
        direction: 'sendonly',
        streams: [stream],
        sendEncodings: [{ maxBitrate: bitrate, maxFramerate: fps }],
      }).sender;
      const params = sender.getParameters();
      params.degradationPreference = priority === 'motion' ? 'maintain-framerate' : 'maintain-resolution';
      await sender.setParameters(params).catch(() => {});
      const sdp = await gather(pc, await pc.createOffer());
      if (this.owns(s) && this.singlePeer(peerId)) await this.send(peerId, { id: s.id, type: 'offer', sdp });
    } catch (error) {
      if (this.session === s) this.stop();
      throw error;
    }
  }

  accept = async () => {
    const s = this.session;
    if (!s?.offer || s.pc || !this.singlePeer(s.peerId)) return;
    this.show(s, 'connecting');
    try {
      const pc = this.connection(s);
      pc.ontrack = ({ track }) => {
        if (this.session !== s || track.kind !== 'video' || s.stream) return;
        s.stream = new MediaStream([track]);
        this.show(s, pc.connectionState === 'connected' ? 'live' : 'connecting');
      };
      await pc.setRemoteDescription({ type: 'offer', sdp: s.offer });
      const sdp = await gather(pc, await pc.createAnswer());
      if (this.session === s && this.singlePeer(s.peerId)) await this.send(s.peerId, { id: s.id, type: 'answer', sdp });
    } catch {
      if (this.session === s) {
        this.stop();
        this.notifyError('No se pudo recibir la pantalla directa.');
      }
    }
  };

  private receive = (packet: Uint8Array, peer?: RemoteParticipant, _kind?: number, topic?: string) => {
    if (topic !== TOPIC || !peer || !this.singlePeer(peer.identity)) return;
    const signal = parse(packet);
    if (!signal) return;
    const current = this.session;
    if (signal.type === 'offer') {
      if (current || !peer.permissions?.canPublish || !peer.permissions.canPublishSources.includes(Track.sourceToProto(Track.Source.ScreenShare))) return;
      const offered = { id: signal.id, peerId: peer.identity, local: false, offer: signal.sdp };
      this.setSession(offered);
      this.show(offered, 'invited');
      return;
    }
    if (!current || current.id !== signal.id || current.peerId !== peer.identity) return;
    if (signal.type === 'stop') this.close();
    else if (current.local && current.pc?.signalingState === 'have-local-offer') {
      void current.pc.setRemoteDescription({ type: 'answer', sdp: signal.sdp }).catch(() => {
        if (this.session === current) this.stop();
      });
    }
  };

  private checkPeer = () => {
    const s = this.session;
    if (!s) return;
    const publisher = s.local ? this.room.localParticipant : this.room.remoteParticipants.get(s.peerId);
    const grant = publisher?.permissions;
    if (!this.singlePeer(s.peerId) || !grant?.canPublish || !grant.canPublishSources.includes(Track.sourceToProto(Track.Source.ScreenShare))) this.stop();
  };

  private close(): Session | undefined {
    const s = this.session;
    if (!s) return;
    this.session = undefined;
    window.clearTimeout(s.timer);
    s.pc?.close();
    s.stream?.getTracks().forEach((t) => t.stop());
    this.view(null);
    return s;
  }

  stop = () => {
    const s = this.close();
    if (s && this.room.state === ConnectionState.Connected) {
      void Promise.resolve().then(() => this.send(s.peerId, { id: s.id, type: 'stop' })).catch(() => {});
    }
  };

  dispose() {
    this.room.off(RoomEvent.DataReceived, this.receive);
    this.room.off(RoomEvent.ParticipantConnected, this.checkPeer);
    this.room.off(RoomEvent.ParticipantDisconnected, this.checkPeer);
    this.room.off(RoomEvent.ParticipantPermissionsChanged, this.checkPeer);
    this.room.off(RoomEvent.Reconnecting, this.stop);
    this.room.off(RoomEvent.Disconnected, this.stop);
    this.stop();
  }
}
