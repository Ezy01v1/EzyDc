import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { toast } from '../../../stores/ui';
import { type LocalMusic, musicPosition, useMusic } from './music';
import { useMusicVolume } from './musicVolume';

/** Hueco de la barra lateral donde se coloca; `full` si su pestaña está abierta. */
export interface DockPlace { top: number; left: number; width: number; height: number; full: boolean; clipTop: number; clipBottom: number }

/** Música compartida. Se queda montada al cambiar de pantalla para no cortar la canción. */
export function MusicDock({ channelId, canControl, open, onOpen, place, hidden }: { channelId: string; canControl: boolean; open: boolean; onOpen: (open: boolean) => void; place: DockPlace | null; hidden: boolean }) {
  const { music, act } = useMusic(channelId);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const { volume, setVolume } = useMusicVolume();
  const current = music?.current ?? null;

  // Si alguien pone música, se abre sola; si la cierras, no vuelve hasta que tú la abras o empiece otra tanda.
  const hadMusic = useRef(false);
  useEffect(() => {
    if (current && !hadMusic.current) onOpen(true);
    hadMusic.current = !!current;
  }, [current, onOpen]);

  if (!open || !music) return null;

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!url.trim() || busy) return;
    setBusy(true);
    if (await act({ action: 'add', url })) setUrl('');
    setBusy(false);
  }
  const next = (quiet = false) => { if (current) void act({ action: 'next', itemId: current.id }, quiet); };
  const setPlayback = (playing: boolean) => current
    ? act({ action: playing ? 'play' : 'pause', itemId: current.id })
    : Promise.resolve(false);
  return (
    <aside className="music-dock" aria-label="Música de la llamada" data-docked={place ? (place.full ? 'full' : 'compact') : undefined}
      data-playing={current ? true : undefined} style={place ? { top: place.top, left: place.left, width: place.width, height: place.height, clipPath: `inset(${place.clipTop}px 0 ${place.clipBottom}px)` } : hidden ? { visibility: 'hidden' } : undefined}>
      <header><Icon name="music_note" /><h2 className="truncate">{current ? current.title : 'Música'}</h2>{(!place || current) && <button className="icon-button" aria-label="Cerrar música" title={current ? 'Dejar de oírla solo tú' : 'Cerrar'} onClick={() => onOpen(false)}><Icon name="close" size={18} /></button>}</header>
      {current && (
        <>
          <div className="music-player" data-source={current.source}>
            {current.source === 'youtube'
              ? <YouTube key={current.id} music={music} volume={volume} onSeek={canControl ? (positionMs) => void act({ action: "seek", itemId: current.id, positionMs }) : undefined} onPlaybackChange={canControl ? setPlayback : undefined} onEnded={() => canControl && next(true)} />
              : <iframe key={current.id} src={`https://open.spotify.com/embed/${current.ref}`} title={current.title} allow="autoplay; encrypted-media; clipboard-write" />}
          </div>
          {current.source === 'spotify' && <p className="hint">Con Spotify cada persona pulsa reproducir. Entera solo si has entrado en tu cuenta; en el programa de Windows puede sonar solo un fragmento.</p>}
          <div className="music-controls">
            {canControl && current.source === 'youtube' && <button className="icon-button" aria-label={music.playing ? 'Pausar para todos' : 'Reproducir para todos'} title={music.playing ? 'Pausar para todos' : 'Reproducir para todos'} onClick={() => void setPlayback(!music.playing)}><Icon name={music.playing ? 'pause' : 'play_arrow'} /></button>}
            {canControl && <button className="icon-button" aria-label="Siguiente" title="Siguiente" onClick={() => next()}><Icon name="skip_next" /></button>}
            {current.source === 'youtube' && <label title="Volumen, solo para ti"><Icon name="volume_up" size={18} /><input type="range" min={0} max={100} value={volume} aria-label="Volumen de la música" onChange={(e) => setVolume(Number(e.target.value))} /></label>}
            {canControl && <button className="btn-secondary btn-sm" onClick={() => void act({ action: 'stop' })}>Quitar</button>}
          </div>
        </>
      )}
      {music.queue.length > 0 && (
        <ul className="music-queue" aria-label="A continuación">
          {music.queue.map((item, index) => <li key={item.id}>
            <span className="min-w-0 flex-1 truncate">{item.title}</span>
            {canControl && <>
              <button className="icon-button" aria-label={`Subir ${item.title}`} disabled={index === 0} onClick={() => void act({ action: 'move', itemId: item.id, direction: 'up' })}>↑</button>
              <button className="icon-button" aria-label={`Bajar ${item.title}`} disabled={index === music.queue.length - 1} onClick={() => void act({ action: 'move', itemId: item.id, direction: 'down' })}>↓</button>
              <button className="icon-button" aria-label={`Quitar ${item.title}`} onClick={() => void act({ action: 'remove', itemId: item.id })}><Icon name="close" size={16} /></button>
            </>}
          </li>)}
        </ul>
      )}
      {canControl
        ? <form onSubmit={(e) => void add(e)}><input className="input" type="url" value={url} placeholder="Enlace de YouTube o Spotify" aria-label="Enlace de YouTube o Spotify" onChange={(e) => setUrl(e.target.value)} /><button className="btn-primary" disabled={busy || !url.trim()}>{busy ? 'Añadiendo…' : 'Añadir'}</button></form>
        : !current && <p className="hint">Nadie ha puesto música todavía.</p>}
    </aside>
  );
}

// ── Reproductor oficial de YouTube ──
interface YtPlayer { playVideo(): void; pauseVideo(): void; seekTo(s: number, allow: boolean): void; getCurrentTime(): number; getDuration(): number; getPlayerState(): number; setVolume(v: number): unknown; unMute(): unknown; destroy(): void }
interface YtApi { Player: new (el: HTMLElement, o: object) => YtPlayer }
declare global { interface Window { YT?: YtApi; onYouTubeIframeAPIReady?: () => void } }
const PLAYING = 1;
const PAUSED = 2;
const ENDED = 0;
const CUED = 5;

let loading: Promise<YtApi> | null = null;
function loadApi(): Promise<YtApi> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  loading ??= new Promise<YtApi>((resolve, reject) => {
    window.onYouTubeIframeAPIReady = () => resolve(window.YT!);
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { s.remove(); loading = null; reject(new Error('youtube')); };
    document.head.append(s);
  });
  return loading;
}

function YouTube({ music, volume, onEnded, onPlaybackChange, onSeek }: {
  music: LocalMusic;
  volume: number;
  onEnded: () => void;
  onSeek?: (positionMs: number) => void;
  onPlaybackChange?: (playing: boolean) => Promise<boolean>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [duration, setDuration] = useState(0);
  const [blocked, setBlocked] = useState(false);
  const player = useRef<YtPlayer | null>(null);
  const latest = useRef({ music, volume, onEnded, onPlaybackChange });
  latest.current = { music, volume, onEnded, onPlaybackChange };
  const aligned = useRef<boolean | null>(null);
  const sending = useRef(false);

  function applyVolume() {
    const p = player.current;
    if (!p) return;
    p.setVolume(latest.current.volume);
    if (latest.current.volume > 0) p.unMute(); // YouTube recuerda por su cuenta si lo silenciaste
  }
  function sync(force: boolean) {
    const p = player.current;
    if (!p) return;
    const m = latest.current.music;
    const want = musicPosition(m) / 1000;
    const target = m.playing ? PLAYING : PAUSED;
    if (force) aligned.current = p.getPlayerState() === target ? m.playing : null;
    if (Math.abs(p.getCurrentTime() - want) > (force ? 1.5 : 4)) p.seekTo(want, true);
    if (force && p.getPlayerState() !== target) {
      if (m.playing) p.playVideo();
      else p.pauseVideo();
    }
  }

  useEffect(() => {
    let live = true;
    let created: YtPlayer | null = null;
    loadApi().then((YT) => {
      if (!live || !box.current) return;
      const el = document.createElement('div');
      box.current.replaceChildren(el);
      created = new YT.Player(el, {
        width: '100%', height: '100%', videoId: latest.current.music.current!.ref,
        playerVars: { playsinline: 1, rel: 0, origin: location.origin, start: Math.floor(musicPosition(latest.current.music) / 1000) },
        events: {
          onReady: () => { if (!live) return; player.current = created; applyVolume(); sync(true); },
          onAutoplayBlocked: () => { if (live) setBlocked(true); },
          onStateChange: ({ data }: { data: number }) => {
            if (!live) return;
            const { music: room, onEnded: advance, onPlaybackChange: change } = latest.current;
            if (data === ENDED && room.playing && !sending.current) advance();
            if (data === CUED && !room.playing) aligned.current = false;
            if (data !== PLAYING && data !== PAUSED) return;
            const playing = data === PLAYING;
            if (playing) {
              setBlocked(false);
              setDuration(player.current?.getDuration() ?? 0);
            }
            if (playing === room.playing) {
              aligned.current = playing;
              return;
            }
            // Acepta controles del reproductor una vez que aplicó el estado de la sala.
            if (aligned.current !== room.playing || sending.current || !change) return;
            sending.current = true;
            void change(playing).then((ok) => {
              if (live && !ok) sync(true);
            }).finally(() => { sending.current = false; });
          },
          onError: () => { if (!live) return; toast('Ese vídeo no se puede reproducir aquí. Pasamos al siguiente.', 'error'); latest.current.onEnded(); },
        },
      });
    }).catch(() => { if (live) toast('No se pudo cargar YouTube', 'error'); });
    // Corrige el reloj solo mientras se reproduce el vídeo.
    const timer = window.setInterval(() => { if (player.current?.getPlayerState() === PLAYING && latest.current.music.playing) sync(false); }, 10_000);
    return () => { live = false; window.clearInterval(timer); player.current = null; created?.destroy(); };
  }, []);
  useEffect(() => { sync(true); }, [music.playing, music.startedAt]);
  // Con llaves: YouTube devuelve el reproductor y React lo ejecutaría como función de limpieza.
  useEffect(() => { applyVolume(); }, [volume]);
  return <>
    <div ref={box} className="music-video" />
    {blocked && music.playing && <button type="button" className="btn-primary music-blocked" onClick={() => sync(true)}>Activar reproducción</button>}
    {duration > 0 && <SharedProgress music={music} duration={duration} onSeek={onSeek} />}
  </>;
}

function SharedProgress({ music, duration, onSeek }: { music: LocalMusic; duration: number; onSeek?: (positionMs: number) => void }) {
  const [, tick] = useState(0);
  const [draft, setDraft] = useState<number | null>(null);
  useEffect(() => {
    if (!music.playing) return;
    const timer = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(timer);
  }, [music.playing]);
  const position = draft ?? Math.min(Math.floor(musicPosition(music) / 1000), Math.ceil(duration));
  function apply() {
    if (draft === null) return;
    onSeek?.(draft * 1000);
    setDraft(null);
  }
  return <label className="field"><span>Progreso compartido · {Math.floor(position / 60)}:{String(position % 60).padStart(2, '0')}</span>
    <input type="range" min={0} max={Math.ceil(duration)} value={position} disabled={!onSeek}
      onChange={(e) => setDraft(Number(e.target.value))} onPointerUp={apply} onPointerCancel={() => setDraft(null)} onKeyUp={apply} onBlur={apply} />
  </label>;
}
