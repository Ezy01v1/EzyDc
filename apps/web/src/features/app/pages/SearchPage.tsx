import type { DmChannelDto, MessageSearchResult, Page, ServerDetail, ServerListItem, UserPublic } from '@ezydc/shared';
import { useQueries, useQuery } from '@tanstack/react-query';
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Avatar, SpaceIcon } from '../../../components/Avatar';
import { Icon, type IconName } from '../../../components/Icon';
import { EmptyState } from '../../../components/States';
import { api } from '../../../lib/api';
import { displayName, relativeTime } from '../../../lib/format';
import { communityPath } from '../../../lib/lastServer';
import { qk, queryClient } from '../../../lib/queryClient';
import { addRecentSearch, clearRecentSearches, loadRecentSearches, normalize } from '../../../lib/search';
import { messageLink } from '../../../lib/messageLink';
import { errorText, toast } from '../../../stores/ui';
import { dmTitle } from '../dms/DmView';
import { openDm } from '../dms/NewDmModal';

type Kind = 'people' | 'channels' | 'communities' | 'chats' | 'messages';
const KINDS: { id: Kind; label: string }[] = [
  { id: 'people', label: 'Personas' },
  { id: 'channels', label: 'Canales' },
  { id: 'communities', label: 'Comunidades' },
  { id: 'chats', label: 'Conversaciones' },
  { id: 'messages', label: 'Mensajes' },
];
interface Result { key: string; kind: Kind; title: string; detail: string; icon?: IconName; user?: UserPublic; server?: ServerListItem; open: () => void | Promise<void> }
const PER_GROUP = 6;

export default function SearchPage({ servers }: { servers: ServerListItem[] }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<Kind | 'all'>('all');
  const [authorId, setAuthor] = useState('');
  const [channelId, setChannel] = useState('');
  const [fromDate, setFrom] = useState('');
  const [toDate, setTo] = useState('');
  const [cursor, setCursor] = useState(0);
  const [recent, setRecent] = useState(loadRecentSearches);
  const list = useRef<HTMLDivElement>(null);
  const { data: dms = [] } = useQuery({ queryKey: qk.dms, queryFn: () => api<DmChannelDto[]>('/users/me/channels') });
  const { data: contacts = [] } = useQuery({ queryKey: ['contacts'], queryFn: () => api<UserPublic[]>('/users/me/contacts'), staleTime: 60_000 });
  const details = useQueries({ queries: servers.map((s) => ({ queryKey: qk.server(s.id), queryFn: () => api<ServerDetail>(`/servers/${s.id}`), staleTime: 60_000 })), combine: (r) => r.flatMap((x) => (x.data ? [x.data] : [])) });
  const term = normalize(query);
  // Los mensajes los busca el servidor: se espera a que se deje de escribir.
  const [typed, setTyped] = useState('');
  useEffect(() => {
    const t = window.setTimeout(() => setTyped(query.trim()), 300);
    return () => window.clearTimeout(t);
  }, [query]);
  const wantsMessages = typed.length >= 2 && (kind === 'all' || kind === 'messages');
  const filters = new URLSearchParams({ q: typed.slice(0, 100), limit: '50' });
  for (const [name, value] of Object.entries({ authorId, channelId, fromDate, toDate })) if (value) filters.set(name, value);
  const found = useQuery({ queryKey: ['search-messages', filters.toString()], queryFn: ({ signal }) => api<Page<MessageSearchResult>>(`/search/messages?${filters}`, { signal }), enabled: wantsMessages });

  const groups = useMemo(() => {
    if (!term) return [];
    const go = (url: string) => () => navigate(url);
    const all: Record<Kind, Result[]> = {
      people: contacts.map((u) => ({
        key: u.id, kind: 'people', title: displayName(u), detail: `@${u.username}`, user: u,
        open: async () => {
          const dm = await openDm([u.id]);
          await queryClient.invalidateQueries({ queryKey: qk.dms });
          navigate(`/channels/@me/${dm.id}`);
        },
      })),
      channels: details.flatMap((s) => s.channels.filter((c) => c.type !== 'CATEGORY').map((c): Result => ({
        key: c.id, kind: 'channels', title: c.type === 'VOICE' ? (c.name ?? 'Voz') : `#${c.name}`, detail: s.name,
        icon: c.type === 'VOICE' ? 'headphones' : c.type === 'ANNOUNCEMENT' ? 'campaign' : 'tag', open: go(`/channels/${s.id}/${c.id}`),
      }))),
      communities: servers.map((s) => ({ key: s.id, kind: 'communities', title: s.name, detail: 'Comunidad', server: s, open: go(communityPath(s.id)) })),
      chats: dms.map((d) => ({ key: d.id, kind: 'chats', title: dmTitle(d), detail: d.type === 'GROUP_DM' ? 'Grupo privado' : 'Mensaje directo', icon: d.type === 'GROUP_DM' ? 'group' : 'chat_bubble', open: go(`/channels/@me/${d.id}`) })),
      messages: (wantsMessages ? (found.data?.items ?? []) : []).map((m) => ({
        key: m.message.id, kind: 'messages', title: m.message.text, icon: 'chat',
        detail: `${m.message.author ? displayName(m.message.author) : 'Alguien'} en ${m.serverId ? `${m.channelType === 'THREAD' || m.channelType === 'VOICE' ? '' : '#'}${m.channelName} · ${m.serverName}` : (m.channelName ?? 'un grupo')} · ${relativeTime(m.message.createdAt)}`,
        open: go(messageLink(m.serverId, m.channelId, m.message.id, m.parentId)),
      })),
    };
    return KINDS.filter((k) => kind === 'all' || kind === k.id).map((k) => ({
      ...k,
      results: all[k.id]
        .filter((r) => k.id === 'messages' || normalize(r.title).includes(term) || (k.id === 'people' && normalize(r.detail).includes(term)))
        .sort((a, b) => k.id === 'messages' ? 0 : Number(normalize(b.title).replace(/^#/, '').startsWith(term)) - Number(normalize(a.title).replace(/^#/, '').startsWith(term)))
        .slice(0, kind === 'all' ? PER_GROUP : 50),
    })).filter((g) => g.results.length);
  }, [term, kind, contacts, details, servers, dms, navigate, found.data, wantsMessages]);
  const flat = groups.flatMap((g) => g.results);
  const active = Math.min(cursor, Math.max(0, flat.length - 1));

  useEffect(() => setCursor(0), [term, kind]);
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [active]);

  async function choose(r: Result) {
    addRecentSearch(query.trim());
    try { await r.open(); } catch (e) { toast(errorText(e), 'error'); }
  }
  function onKey(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (flat.length) setCursor((active + (e.key === 'ArrowDown' ? 1 : -1) + flat.length) % flat.length);
    } else if (e.key === 'Enter' && flat[active]) { e.preventDefault(); void choose(flat[active]); }
    else if (e.key === 'Escape') { if (query) setQuery(''); else navigate(-1); }
  }

  return (
    <main className="page page-narrow">
      <h1 className="sr-only">Buscar</h1>
      <label className="search-field search-field-lg">
        <Icon name="search" />
        <input autoFocus type="text" role="combobox" aria-expanded={flat.length > 0} aria-controls="resultados" aria-activedescendant={flat[active] ? `r-${flat[active].key}` : undefined} aria-label="Buscar personas, canales, comunidades y mensajes" placeholder="Personas, canales, mensajes…" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onKey} />
        {query ? <button type="button" className="icon-button" aria-label="Borrar búsqueda" onClick={() => setQuery('')}><Icon name="close" size={18} /></button> : <kbd>Ctrl K</kbd>}
      </label>
      <div className="chips" role="group" aria-label="Tipo de resultado">
        <button aria-pressed={kind === 'all'} onClick={() => setKind('all')}>Todo</button>
        {KINDS.map((k) => <button key={k.id} aria-pressed={kind === k.id} onClick={() => setKind(k.id)}>{k.label}</button>)}
      </div>
      {kind === 'messages' && <div className="card two-columns p-3">
        <label className="field"><span>Autor</span><select className="input" value={authorId} onChange={(e) => setAuthor(e.target.value)}>
          <option value="">Cualquier autor</option>{[...new Map([...contacts, ...(found.data?.items.flatMap((m) => m.message.author ? [m.message.author] : []) ?? [])].map((u) => [u.id, u])).values()].map((u) => <option key={u.id} value={u.id}>{displayName(u)}</option>)}
        </select></label>
        <label className="field"><span>Canal</span><select className="input" value={channelId} onChange={(e) => setChannel(e.target.value)}>
          <option value="">Cualquier canal</option>{details.flatMap((s) => s.channels.filter((c) => c.type === 'TEXT' || c.type === 'ANNOUNCEMENT').map((c) => <option key={c.id} value={c.id}>{s.name} · {c.name}</option>))}
          {dms.map((d) => <option key={d.id} value={d.id}>{dmTitle(d)}</option>)}
        </select></label>
        <label className="field"><span>Desde (UTC)</span><input className="input" type="date" value={fromDate} max={toDate || undefined} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="field"><span>Hasta (UTC)</span><input className="input" type="date" value={toDate} min={fromDate || undefined} onChange={(e) => setTo(e.target.value)} /></label>
      </div>}
      {recent.length > 0 && !term && (
        <section className="recent">
          <h2 className="eyebrow">Búsquedas recientes</h2>
          <div className="chips">
            {recent.map((r) => <button key={r} onClick={() => setQuery(r)}><Icon name="history" size={16} />{r}</button>)}
            <button onClick={() => { clearRecentSearches(); setRecent([]); }}>Limpiar</button>
          </div>
        </section>
      )}
      <div ref={list} id="resultados" role="listbox" aria-label="Resultados" className={flat.length ? 'card search-results' : ''}>
        {groups.map((g) => (
          <div key={g.id} role="group" aria-label={g.label}>
            <h2>{g.label}</h2>
            {g.results.map((r) => {
              const i = flat.indexOf(r);
              return (
                <button key={r.key} id={`r-${r.key}`} type="button" role="option" aria-selected={i === active} tabIndex={-1} className="search-result" onMouseMove={() => i !== active && setCursor(i)} onClick={() => void choose(r)}>
                  {r.user ? <Avatar user={r.user} size={32} /> : r.server ? <SpaceIcon name={r.server.name} iconUrl={r.server.iconUrl} size={32} /> : <span className="glyph glyph-sm"><Icon name={r.icon!} size={18} /></span>}
                  <span className="min-w-0 flex-1 truncate"><strong><Highlight text={r.title} term={term} /></strong> <small>· {r.detail}</small></span>
                  {i === active && <Icon name="keyboard_return" size={18} className="text-accent" />}
                </button>
              );
            })}
          </div>
        ))}
        {flat.length > 0 && <p className="search-hint"><kbd>↑</kbd><kbd>↓</kbd> para moverse · <kbd>Intro</kbd> para abrir · <kbd>Esc</kbd> para borrar</p>}
      </div>
      {!flat.length && (term ? <EmptyState icon="search" title="Sin coincidencias">No encontramos nada con «{query.trim()}».{found.isFetching && ' Buscando en los mensajes…'}{found.isError && ' No se pudo buscar en los mensajes.'}</EmptyState>
        : <EmptyState icon="search" title="¿A quién buscas?">Escribe un nombre para saltar a una persona, un canal o una comunidad.</EmptyState>)}
    </main>
  );
}

function Highlight({ text, term }: { text: string; term: string }) {
  // normalize conserva la longitud (solo quita tildes de letras precompuestas).
  const at = normalize(text).indexOf(term);
  if (at < 0 || !term) return <>{text}</>;
  return <>{text.slice(0, at)}<mark>{text.slice(at, at + term.length)}</mark>{text.slice(at + term.length)}</>;
}
