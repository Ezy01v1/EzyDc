import { CALL_RING_MS, type CallOutcome, type IncomingCallDto, type StartCallResult, type UserPublic } from '@ezydc/shared';
import { create } from 'zustand';
import { api, ApiError } from '../lib/api';
import { displayName } from '../lib/format';
import { roomPath, useCallStore } from './call';
import { errorText, toast } from './ui';

export interface Outgoing {
  channelId: string;
  peer: UserPublic;
  /** Id del servidor; null mientras se pide. */
  id: string | null;
  status: 'calling' | CallOutcome;
  /** Entrarás con el micrófono encendido. */
  mic: boolean;
}
type Go = (path: string) => void;

interface RingState { incoming: IncomingCallDto | null; outgoing: Outgoing | null }

/** Llamadas directas que están sonando. Al contestar pasan a ser la llamada de `useCallStore`. */
export const useRing = create<RingState>(() => ({ incoming: null, outgoing: null }));
const { getState: get, setState: set } = useRing;

// Por si el aviso del servidor se pierde en una reconexión.
let incomingTimer: ReturnType<typeof setTimeout> | undefined;
let outgoingTimer: ReturnType<typeof setTimeout> | undefined;
const GRACE_MS = 3_000;

function setIncoming(incoming: IncomingCallDto | null) {
  clearTimeout(incomingTimer);
  set({ incoming });
  if (incoming) incomingTimer = setTimeout(() => setIncoming(null), incoming.expiresInMs + GRACE_MS);
}
function setOutgoing(outgoing: Outgoing | null) {
  clearTimeout(outgoingTimer);
  set({ outgoing });
}
const finish = (o: Outgoing, status: CallOutcome) => setOutgoing({ ...o, status });
const hangUp = (channelId: string, id: string) => void api(`/calls/${channelId}/end`, { method: 'POST', body: { id } }).catch(() => {});

function connect(channelId: string, peer: UserPublic, mic: boolean, go: Go) {
  const destination = { channelId, serverId: '@me', serverName: 'Mensajes', name: displayName(peer), peer, mic };
  useCallStore.getState().join(destination);
  go(roomPath(destination));
}

export async function startCall(channelId: string, peer: UserPublic, go: Go): Promise<void> {
  if (get().outgoing?.status === 'calling') return;
  const { incoming } = get();
  if (incoming?.channelId === channelId) return acceptCall(go);
  const call: Outgoing = { channelId, peer, id: null, status: 'calling', mic: true };
  setOutgoing(call);
  // El micrófono puede cambiar mientras se pide: es la misma llamada si sigue sin id.
  const current = () => { const o = get().outgoing; return o && o.channelId === channelId && !o.id && o.status === 'calling' ? o : null; };
  try {
    const { state, id } = await api<StartCallResult>(`/calls/${channelId}`, { method: 'POST' });
    const now = current();
    if (!now) { if (id) hangUp(channelId, id); return; } // se canceló antes de la respuesta
    if (state === 'accepted') { setOutgoing(null); connect(channelId, peer, now.mic, go); return; }
    if (state === 'busy' || !id) { finish(now, 'busy'); return; }
    setOutgoing({ ...now, id });
    outgoingTimer = setTimeout(() => { const o = get().outgoing; if (o?.id === id) finish(o, 'missed'); }, CALL_RING_MS + GRACE_MS);
  } catch (e) {
    if (current()) setOutgoing(null);
    toast(errorText(e, 'No se pudo llamar'), 'error');
  }
}

/** Cancela si aún suena; si ya terminó, solo cierra el aviso. */
export function closeOutgoing(): void {
  const o = get().outgoing;
  setOutgoing(null);
  if (o?.status === 'calling' && o.id) hangUp(o.channelId, o.id);
}
export const toggleOutgoingMic = () => set((s) => (s.outgoing ? { outgoing: { ...s.outgoing, mic: !s.outgoing.mic } } : s));

export async function acceptCall(go: Go): Promise<void> {
  const call = get().incoming;
  if (!call) return;
  setIncoming(null);
  if (get().outgoing) closeOutgoing();
  try {
    await api(`/calls/${call.channelId}/accept`, { method: 'POST', body: { id: call.id } });
    connect(call.channelId, call.from, true, go);
  } catch (e) {
    toast(e instanceof ApiError && e.status === 404 ? 'La llamada ya terminó' : errorText(e, 'No se pudo contestar'), 'error');
  }
}
export function declineCall(): void {
  const call = get().incoming;
  setIncoming(null);
  if (call) hangUp(call.channelId, call.id);
}

export const receiveRing = (call: IncomingCallDto) => setIncoming(call);
export function receiveCallEnd(p: { id: string; channelId: string; reason: 'accepted' | 'missed' }, go: Go): void {
  const { incoming, outgoing: o } = get();
  if (incoming?.id === p.id) setIncoming(null); // contestada en otro dispositivo, o dejó de sonar
  if (o?.status !== 'calling' || o.channelId !== p.channelId || (o.id && o.id !== p.id)) return;
  if (p.reason === 'missed') return finish(o, 'missed');
  setOutgoing(null);
  connect(o.channelId, o.peer, o.mic, go);
}
/** Al abrir la app o reconectar: quizá ya está sonando. */
export async function syncRing(): Promise<void> {
  const { call } = await api<{ call: IncomingCallDto | null }>('/calls/current');
  if (call || get().incoming) setIncoming(call);
}
export const clearRings = () => { setIncoming(null); setOutgoing(null); };
