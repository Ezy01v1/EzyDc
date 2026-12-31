import { hasPermission, Permission } from '@ezydc/shared';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Avatar } from '../../../components/Avatar';
import { Icon, type IconName } from '../../../components/Icon';
import { isUnread, useReadIndex } from '../../../lib/unread';
import { useServerChat } from '../../../lib/useServerChat';
import type { CallDestination } from '../../../stores/call';
import { InviteModal } from '../modals/InviteModal';
import { useMusic } from './music';
import type { DockPlace } from './MusicDock';
import { RoomChat } from './RoomChat';
import type { Call } from './useCall';

export type PanelTab = 'people' | 'chat' | 'music';
const TABS: { id: PanelTab; label: string }[] = [{ id: 'people', label: 'Personas' }, { id: 'chat', label: 'Chat' }, { id: 'music', label: 'Música' }];

/** Solo cambia lo que oyes tú. */
export function VolumeSlider({ icon, label, value = 100, onChange }: { icon: IconName; label: string; value?: number; onChange: (value: number) => void }) {
  return <label className="volume-slider" title={label}><Icon name={icon} size={16} /><input type="range" min="0" max="100" value={value} aria-label={label} onChange={(e) => onChange(Number(e.target.value))} /></label>;
}

/** Barra lateral de la sala. En pantallas estrechas la música sigue en su ventana flotante. */
export function CallPanel({ call, destination, tab, onTab, wide, musicOpen, onMusic, onPlace }: {
  call: Call; destination: CallDestination; tab: PanelTab; onTab: (tab: PanelTab) => void;
  wide: boolean; musicOpen: boolean; onMusic: (open: boolean) => void; onPlace: (place: DockPlace | null) => void;
}) {
  const { serverId, channelId } = destination;
  const { server, perms } = useServerChat(serverId, channelId);
  const { music } = useMusic(channelId);
  const idx = useReadIndex();
  const [inviting, setInviting] = useState(false);
  const current = music?.current ?? null;
  const channel = server.data?.channels.find((c) => c.id === channelId);
  const unread = tab !== 'chat' && !!channel && isUnread(idx, channelId, channel.lastMessageId);
  const docked = wide && musicOpen && (tab === 'music' || !!current);
  const inRoom = new Set(call.people.map((p) => p.id));

  return (
    <aside className="call-panel" data-tab={tab} aria-label="Panel de la sala">
      <div className="picker-tabs" role="tablist" aria-label="Panel de la sala">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" id={`panel-tab-${t.id}`} aria-controls="panel-body" aria-selected={tab === t.id} onClick={() => onTab(t.id)}>
            {t.label}{t.id === 'people' && ` ${call.count}`}{t.id === 'chat' && unread && <span className="unread-dot" aria-label="Sin leer" />}
          </button>
        ))}
      </div>
      {docked && <DockSlot full={tab === 'music'} source={current?.source} onPlace={onPlace} />}
      <div className="panel-body" id="panel-body" role="tabpanel" aria-labelledby={`panel-tab-${tab}`} hidden={docked && tab === 'music'}>
        {tab === 'people' && (
          <>
            <ul className="call-people">
              {call.people.map((p) => (
                <li key={p.id} data-speaking={p.speaking || undefined}>
                  <span className="person-name"><Avatar user={p.user} size={28} /><span className="truncate">{p.name}</span><Icon name={p.micMuted ? 'mic_off' : 'mic'} size={18} className={p.speaking ? 'text-accent' : ''} /></span>
                  <VolumeSlider icon="volume_up" label={`Volumen de la voz de ${p.name}`} value={call.volumes[p.id]?.voice} onChange={(v) => call.setVolume(p.id, 'voice', v)} />
                  {p.screenAudio && <VolumeSlider icon="screen_share" label={`Volumen de la pantalla de ${p.name}`} value={call.volumes[p.id]?.screen} onChange={(v) => call.setVolume(p.id, 'screen', v)} />}
                </li>
              ))}
              {!call.people.length && <li className="hint">De momento solo estás tú.</li>}
            </ul>
            {server.data && <button type="button" className="btn-secondary w-full" onClick={() => setInviting(true)}><Icon name="person_add" size={18} />Invitar</button>}
          </>
        )}
        {tab === 'chat' && <RoomChat serverId={serverId} channelId={channelId} />}
        {tab === 'music' && (
          <div className="grid gap-3"><p className="hint">{current ? `Está sonando ${current.title}, pero tú no la oyes.` : 'Pon un enlace de YouTube o Spotify para todos.'}</p>
            <button type="button" className="btn-secondary" onClick={() => onMusic(true)}><Icon name="music_note" size={18} />{current ? 'Volver a oírla' : 'Poner música'}</button></div>
        )}
      </div>
      {inviting && server.data && createPortal(
        <InviteModal serverId={serverId} serverName={server.data.name} channels={server.data.channels} canInvite={hasPermission(perms, Permission.CREATE_INVITE)}
          room={{ id: channelId, name: destination.name, inside: inRoom }} onClose={() => setInviting(false)} />, document.body)}
    </aside>
  );
}

/** Hueco que ocupa la música. El reproductor no cambia de sitio en la página: moverlo cortaría la canción. */
function DockSlot({ full, source, onPlace }: { full: boolean; source?: string; onPlace: (place: DockPlace | null) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const measure = () => { const { top, left, width, height } = el.getBoundingClientRect(); onPlace({ top, left, width, height, full }); };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    watch.observe(el.parentElement!);
    const room = el.closest('.call-room');
    room?.addEventListener('animationend', measure); // la entrada de la sala desplaza el hueco
    window.addEventListener('resize', measure);
    return () => { watch.disconnect(); room?.removeEventListener('animationend', measure); window.removeEventListener('resize', measure); };
  }, [full, source, onPlace]);
  useEffect(() => () => onPlace(null), [onPlace]);
  return <div ref={ref} className="dock-slot" data-full={full || undefined} data-source={source} />;
}
