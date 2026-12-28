import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Avatar } from '../../../components/Avatar';
import { desktop } from '../../../lib/desktop';
import { toast } from '../../../stores/ui';
import { CallTimer, Control, DirectVideo, statusText, Video } from './CallSession';
import type { Call } from './useCall';

interface DocumentPip { requestWindow(o: { width: number; height: number }): Promise<Window> }
const pip = (window as unknown as { documentPictureInPicture?: DocumentPip }).documentPictureInPicture;
const inDesktop = !!desktop?.onHidden;

/** Ventana pequeña, siempre visible, con la llamada. En Windows se abre sola al minimizar. */
export function useMiniWindow(active: boolean) {
  const [win, setWin] = useState<Window | null>(null);
  const ref = useRef<Window | null>(null);
  const opening = useRef<symbol | null>(null);
  const auto = useRef(false);

  const close = useCallback(() => {
    opening.current = null;
    ref.current?.close();
    ref.current = null;
    auto.current = false;
    setWin(null);
  }, []);
  const open = useCallback(async (automatic = false) => {
    if (opening.current || (ref.current && !ref.current.closed)) return;
    const request = Symbol();
    opening.current = request;
    auto.current = automatic;
    let w: Window | null | undefined;
    try {
      w = inDesktop
        ? window.open('about:blank', automatic && desktop?.inactiveMiniWindow ? 'ezydc-mini-auto' : 'ezydc-mini')
        : await pip?.requestWindow({ width: 380, height: 290 });
      if (!w) throw new Error('No se pudo abrir la ventana mini');
      if (opening.current !== request) {
        w.close();
        return;
      }
      w.document.title = 'Llamada · ezyDC';
      for (const el of document.querySelectorAll('style, link[rel="stylesheet"]')) {
        const copy = el.cloneNode(true);
        if (el instanceof HTMLLinkElement) (copy as HTMLLinkElement).href = el.href;
        w.document.head.append(copy);
      }
      const from = document.documentElement;
      for (const a of from.attributes) w.document.documentElement.setAttribute(a.name, a.value);
      w.addEventListener('pagehide', () => {
        if (ref.current === w) {
          ref.current = null;
          auto.current = false;
          setWin(null);
        }
      });
      ref.current = w;
      setWin(w);
    } catch {
      w?.close();
      if (opening.current === request) {
        auto.current = false;
        if (!automatic) toast('No se pudo abrir la ventana mini', 'error');
      }
    } finally {
      if (opening.current === request) opening.current = null;
    }
  }, []);

  useEffect(() => { if (!active) close(); }, [active, close]);
  useEffect(() => close, [close]);
  useEffect(() => {
    if (!active) return;
    if (inDesktop) return desktop!.onHidden!((hidden) => {
      if (hidden) void open(true);
      else if (!hidden && auto.current) close();
    });
    if (!pip) return;
    // Chrome puede abrirla solo al cambiar de pestaña durante una llamada.
    const action = 'enterpictureinpicture' as MediaSessionAction;
    try { navigator.mediaSession.setActionHandler(action, () => void open(true)); } catch { return; }
    return () => navigator.mediaSession.setActionHandler(action, null);
  }, [active, open, close]);

  return {
    window: win,
    supported: inDesktop || !!pip,
    toggle: () => (ref.current && !ref.current.closed ? close() : void open()),
  };
}

export function MiniCall({ target, call, name, onLeave }: { target: Window; call: Call; name: string; onLeave: () => void }) {
  const others = call.tiles.filter((t) => !t.me);
  const tile = others.find((t) => t.screen) ?? others.find((t) => t.speaking) ?? others.find((t) => t.track) ?? others[0] ?? call.tiles[0];
  return createPortal(
    <div className="mini-call">
      <div className="mini-stage">{tile?.track ? <Video key={tile.key} track={tile.track} mirror={false} /> : tile?.stream ? <DirectVideo stream={tile.stream} /> : <Avatar user={tile?.user ?? null} size={72} />}</div>
      <div className="mini-foot">
        <div><strong className="block truncate">{name} · <CallTimer since={call.startedAt} /></strong><span className="block truncate">{statusText(call) ?? call.talkerName ?? tile?.label}</span></div>
        {call.canSpeak && <Control icon={call.micOn ? 'mic' : 'mic_off'} label={call.micOn ? 'Silenciar micrófono' : 'Activar micrófono'} on={call.micOn} disabled={call.busy} onClick={call.toggleMic} />}
        <Control icon="call_end" label="Salir" danger onClick={onLeave} />
      </div>
    </div>,
    target.document.body,
  );
}
