import type { UserPublic } from '@ezydc/shared';
import { type ReactNode, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Avatar } from '../../../components/Avatar';
import { Icon, type IconName } from '../../../components/Icon';
import { displayName } from '../../../lib/format';
import { playSound, type SoundName } from '../../../lib/sounds';
import { isMuted, useReadIndex } from '../../../lib/unread';
import { useMediaQuery } from '../../../lib/useMediaQuery';
import { useAuth } from '../../../stores/auth';
import { useCallStore } from '../../../stores/call';
import { acceptCall, closeOutgoing, declineCall, type Outgoing, startCall, toggleOutgoingMic, useRing } from '../../../stores/ring';

const STATUS = { calling: 'Llamando…', missed: 'No contestó', busy: 'Está en otra llamada' } as const;
const dmPath = (channelId: string) => `/channels/@me/${channelId}`;

function useRingtone(name: SoundName, on: boolean) {
  useEffect(() => {
    if (!on) return;
    playSound(name);
    const t = window.setInterval(() => playSound(name), 3_000);
    return () => window.clearInterval(t);
  }, [name, on]);
}

/** Botón de la cabecera del mensaje directo. */
export function CallButton({ channelId, peer }: { channelId: string; peer: UserPublic }) {
  const navigate = useNavigate();
  const calling = useRing((s) => s.outgoing?.status === 'calling');
  const label = calling ? 'Ya estás llamando' : `Llamar a ${displayName(peer)}`;
  return <button type="button" className="icon-button" aria-label={label} title={calling ? label : 'Llamar'} disabled={calling} onClick={() => void startCall(channelId, peer, navigate)}><Icon name="call" /></button>;
}

/** Franja bajo la cabecera del chat mientras llamas y cuando no contestan. */
export function CallStrip({ channelId }: { channelId: string }) {
  const outgoing = useRing((s) => s.outgoing);
  const mobile = useMediaQuery('(max-width: 767px)');
  if (mobile || outgoing?.channelId !== channelId) return null;
  return <section className="ring-strip" aria-label="Llamada"><OutgoingBar call={outgoing} /></section>;
}

function OutgoingBar({ call }: { call: Outgoing }) {
  const navigate = useNavigate();
  return (
    <>
      <span className="ring-who"><Avatar user={call.peer} size={32} /><span className="truncate"><strong>{displayName(call.peer)}</strong> · <span role="status" className={call.status === 'calling' ? 'text-accent' : 'text-fg-muted'}>{STATUS[call.status]}</span></span></span>
      {call.status === 'calling' ? (
        <>
          <button type="button" className="icon-button" aria-pressed={call.mic} aria-label={micLabel(call)} title={micLabel(call)} onClick={toggleOutgoingMic}><Icon name={call.mic ? 'mic' : 'mic_off'} /></button>
          <button type="button" className="btn-danger" onClick={closeOutgoing}><Icon name="call_end" size={18} />Cancelar</button>
        </>
      ) : (
        <>
          <button type="button" className="btn-primary" onClick={() => void startCall(call.channelId, call.peer, navigate)}><Icon name="call" size={18} />Volver a llamar</button>
          <button type="button" className="icon-button" aria-label="Cerrar aviso de llamada" title="Cerrar" onClick={closeOutgoing}><Icon name="close" /></button>
        </>
      )}
    </>
  );
}
const micLabel = (c: Outgoing) => (c.mic ? 'Entrar con el micrófono apagado' : 'Entrar con el micrófono encendido');

/** Llamadas que suenan, visibles en toda la app. */
export function DirectCalls() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { incoming, outgoing } = useRing();
  const active = useCallStore((s) => s.active);
  const mobile = useMediaQuery('(max-width: 767px)');
  const dnd = useAuth((s) => s.user?.status === 'DND');
  const idx = useReadIndex();
  const quiet = dnd || (!!incoming && isMuted(idx, incoming.channelId));
  useRingtone('ring', !!incoming && !quiet);
  useRingtone('ringback', outgoing?.status === 'calling' && !incoming);

  if (incoming) {
    const accept = () => void acceptCall(navigate);
    const warn = active ? `Saldrás de ${active.name}` : null;
    if (mobile) return (
      <RingScreen label="Llamada entrante" tag="Llamada entrante" user={incoming.from} status="Te está llamando" note={warn} ringing>
        <RingAction icon="call_end" label="Rechazar" kind="danger" onClick={declineCall} />
        <RingAction icon="call" label="Contestar" kind="primary" onClick={accept} />
      </RingScreen>
    );
    return (
      <section className="ring-card" role="alertdialog" aria-label={`${displayName(incoming.from)} te está llamando`}>
        <span className="ring-who"><Avatar user={incoming.from} size={56} /><span className="min-w-0"><strong className="block truncate">{displayName(incoming.from)}</strong><span className="block text-fg-muted">Te está llamando</span>{warn && <small className="block truncate">{warn}</small>}</span></span>
        <div><button type="button" className="btn-danger" onClick={declineCall}><Icon name="call_end" size={18} />Rechazar</button>
          <button type="button" className="btn-primary" onClick={accept}><Icon name="call" size={18} />Contestar</button></div>
      </section>
    );
  }
  if (!outgoing) return null;
  if (mobile) return (
    <RingScreen label={STATUS[outgoing.status]} tag="Llamada de voz" user={outgoing.peer} status={STATUS[outgoing.status]}>
      {outgoing.status === 'calling' ? (
        <>
          <RingAction icon={outgoing.mic ? 'mic' : 'mic_off'} label="Micrófono" pressed={outgoing.mic} onClick={toggleOutgoingMic} />
          <RingAction icon="call_end" label="Cancelar" kind="danger" onClick={closeOutgoing} />
        </>
      ) : (
        <>
          <RingAction icon="close" label="Cerrar" onClick={closeOutgoing} />
          <RingAction icon="chat" label="Mensaje" onClick={() => { closeOutgoing(); navigate(dmPath(outgoing.channelId)); }} />
          <RingAction icon="call" label="Volver a llamar" kind="primary" onClick={() => void startCall(outgoing.channelId, outgoing.peer, navigate)} />
        </>
      )}
    </RingScreen>
  );
  // En su chat ya se ve la franja; fuera de él, una tarjeta para no perder la llamada de vista.
  if (pathname === dmPath(outgoing.channelId) && active?.channelId !== outgoing.channelId) return null;
  return <section className="ring-card ring-strip" aria-label="Llamada"><OutgoingBar call={outgoing} /></section>;
}

function RingScreen({ label, tag, user, status, note, ringing, children }: { label: string; tag: string; user: UserPublic; status: string; note?: string | null; ringing?: boolean; children: ReactNode }) {
  return (
    <section className="ring-screen" role="dialog" aria-modal="true" aria-label={label}>
      <span className="tag">ezyDC · {tag}</span>
      <div className="ring-person" data-ringing={ringing || undefined}><Avatar user={user} size={120} /><h2>{displayName(user)}</h2><p role="status">{status}</p>{note && <small>{note}</small>}</div>
      <div className="ring-actions">{children}</div>
    </section>
  );
}
function RingAction({ icon, label, kind, pressed, onClick }: { icon: IconName; label: string; kind?: 'primary' | 'danger'; pressed?: boolean; onClick: () => void }) {
  return <button type="button" className="ring-action" data-kind={kind} aria-pressed={pressed} onClick={onClick}><span><Icon name={icon} size={26} /></span>{label}</button>;
}
