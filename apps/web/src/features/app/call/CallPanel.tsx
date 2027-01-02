import { type DmChannelDto, hasPermission, Permission } from '@ezydc/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Avatar } from '../../../components/Avatar';
import { Icon, type IconName } from '../../../components/Icon';
import { api } from '../../../lib/api';
import { qk } from '../../../lib/queryClient';
import { isUnread, useReadIndex } from '../../../lib/unread';
import { useServerChat } from '../../../lib/useServerChat';
import type { CallDestination } from '../../../stores/call';
import { InviteModal } from '../modals/InviteModal';
import { useMusic } from './music';
import type { DockPlace } from './MusicDock';
import { DmRoomChat, RoomChat } from './RoomChat';
import type { Call } from './useCall';

export type PanelTab = 'people' | 'chat' | 'music';
const TABS: { id: PanelTab; label: string }[] = [{ id: 'people', label: 'Personas' }, { id: 'chat', label: 'Chat' }, { id: 'music', label: 'Música' }];

/** Solo cambia lo que oyes tú. */
export function VolumeSlider({ icon, label, value = 100, onChange }: { icon: IconName; label: string; value?: number; onChange: (value: number) => void }) {
  return <label className="volume-slider" title={label}><Icon name={icon} size={16} /><input type="range" min="0" max="100" value={value} aria-label={label} onChange={(e) => onChange(Number(e.target.value))} /></label>;
}

/** Barra lateral de la sala; en pantallas estrechas va debajo de las personas. */
export function CallPanel({ call, destination, tab, onTab, musicOpen, onMusic, onPlace }: {
  call: Call; destination: CallDestination; tab: PanelTab; onTab: (tab: PanelTab) => void;
  musicOpen: boolean; onMusic: (open: boolean) => void; onPlace: (place: DockPlace | null) => void;
}) {
  const { serverId, channelId } = destination;
  const { server, perms } = useServerChat(destination.peer ? null : serverId, channelId);
  const { data: dms } = useQuery({ queryKey: qk.dms, queryFn: () => api<DmChannelDto[]>('/users/me/channels'), enabled: !!destination.peer });
  const { music } = useMusic(channelId);
  const idx = useReadIndex();
  const [inviting, setInviting] = useState(false);
  const current = music?.current ?? null;
  const channel = (destination.peer ? dms : server.data?.channels)?.find((c) => c.id === channelId);
  const unread = tab !== 'chat' && !!channel && isUnread(idx, channelId, channel.lastMessageId);
  const docked = musicOpen && (tab === 'music' || !!current);
  const inRoom = new Set(call.people.map((p) => p.id));
  // En pantallas estrechas, la pestaña que eliges sube a la vista.
  const panel = useRef<HTMLElement>(null);
  const shownTab = useRef(tab);
  useEffect(() => {
    if (shownTab.current === tab) return;
    shownTab.current = tab;
    const el = panel.current!;
    const body = el.parentElement!;
    body.scrollBy({ top: el.getBoundingClientRect().top - body.getBoundingClientRect().top, behavior: 'smooth' });
  }, [tab]);

  return (
    <aside ref={panel} className="call-panel" data-tab={tab} aria-label="Panel de la sala">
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
        {tab === 'chat' && (destination.peer ? <DmRoomChat channelId={channelId} /> : <RoomChat serverId={serverId} channelId={channelId} />)}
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
    const body = el.closest('.call-body')!;
    const measure = () => {
      const { top, left, width, height, bottom } = el.getBoundingClientRect();
      const view = body.getBoundingClientRect(); // al desplazar la sala, no debe asomar por la cabecera ni por los controles
      onPlace({ top, left, width, height, full, clipTop: Math.max(0, view.top - top), clipBottom: Math.max(0, bottom - view.bottom) });
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    watch.observe(el.parentElement!);
    watch.observe(body);
    const room = el.closest('.call-room');
    room?.addEventListener('animationend', measure); // la entrada de la sala desplaza el hueco
    body.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    return () => { watch.disconnect(); body.removeEventListener('scroll', measure); room?.removeEventListener('animationend', measure); window.removeEventListener('resize', measure); };
  }, [full, source, onPlace]);
  useEffect(() => () => onPlace(null), [onPlace]);
  return <div ref={ref} className="dock-slot" data-full={full || undefined} data-source={source} />;
}
