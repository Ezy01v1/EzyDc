import type { DmChannelDto, ServerDetail, ServerListItem } from '@ezydc/shared';
import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Avatar } from '../../components/Avatar';
import { Icon } from '../../components/Icon';
import { Modal } from '../../components/Modal';
import { api } from '../../lib/api';
import { displayName } from '../../lib/format';
import { qk } from '../../lib/queryClient';
import { useAuth } from '../../stores/auth';
import { useLive } from '../../stores/live';
const RecentMentions = lazy(() => import('./RecentMentions'));
const UserSettings = lazy(() => import('./settings/UserSettings'));

export function AppHeader({ servers }: { servers: ServerListItem[] }) {
  const { serverId } = useParams();
  const user = useAuth((s) => s.user);
  const mobileSidebar = useLive((s) => s.mobileSidebar);
  const [search, setSearch] = useState(false);
  const [inbox, setInbox] = useState(false);
  const [settings, setSettings] = useState<'profile' | 'appearance' | null>(null);
  useEffect(() => { const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearch(true); } }; window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey); }, []);
  const server = servers.find((s) => s.id === serverId);
  return <>
    <header className="app-header">
      <div className="app-location"><button className="app-icon-button mobile-navigation" aria-label="Abrir o cerrar navegación" aria-expanded={mobileSidebar} onClick={() => useLive.getState().set({ mobileSidebar: !useLive.getState().mobileSidebar })}><Icon name="menu" /></button><span className="location-mark" /><span className="location-home">Tu espacio</span><span className="location-slash">/</span><strong>{server?.name ?? 'Mensajes'}</strong></div>
      <div className="app-header-actions"><button className="quick-search-button" onClick={() => setSearch(true)} aria-label="Buscar conversación, canal o servidor"><Icon name="search" size={16} /><span>Buscar una conversación</span><kbd>Ctrl K</kbd></button><button className="app-icon-button" aria-label="Menciones recientes" title="Menciones recientes" onClick={() => setInbox(true)}><Icon name="bell" /></button><button className="app-icon-button appearance-shortcut" aria-label="Apariencia" title="Apariencia" onClick={() => setSettings('appearance')}><Icon name="palette" /></button><span className="header-divider" /><button className="header-account" aria-label="Ajustes de usuario" onClick={() => setSettings('profile')}><span>{displayName(user)}</span><Avatar user={user} size={30} /></button></div>
    </header>
    {search && <QuickSwitcher servers={servers} serverId={serverId} onClose={() => setSearch(false)} />}
    <Suspense fallback={null}>{inbox && <RecentMentions onClose={() => setInbox(false)} />}{settings && <UserSettings initialTab={settings} onClose={() => setSettings(null)} />}</Suspense>
  </>;
}

function QuickSwitcher({ servers, serverId, onClose }: { servers: ServerListItem[]; serverId?: string; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const { data: dms = [] } = useQuery({ queryKey: qk.dms, queryFn: () => api<DmChannelDto[]>('/users/me/channels') });
  const { data: server } = useQuery({ queryKey: qk.server(serverId ?? ''), queryFn: () => api<ServerDetail>(`/servers/${serverId}`), enabled: !!serverId && serverId !== '@me' });
  const entries = [
    { id: 'home', label: 'Amigos y mensajes directos', description: 'Tu espacio', url: '/channels/@me' },
    ...dms.map((dm) => ({ id: dm.id, label: dm.name ?? dm.recipients.map(displayName).join(', '), description: dm.type === 'GROUP_DM' ? 'Grupo privado' : 'Mensaje directo', url: `/channels/@me/${dm.id}` })),
    ...(server?.channels ?? []).filter((c) => c.type !== 'CATEGORY').map((c) => ({ id: c.id, label: c.name ?? 'Canal', description: server?.name ?? 'Canal', url: `/channels/${serverId}/${c.id}` })),
    ...servers.map((s) => ({ id: s.id, label: s.name, description: 'Comunidad', url: `/channels/${s.id}` })),
  ].filter((entry) => `${entry.label} ${entry.description}`.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  return <Modal title="Encuentra tu espacio" onClose={onClose}><label className="switcher-input"><Icon name="search" /><input className="input" autoFocus aria-label="Buscar conversaciones, canales y servidores" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Personas, canales o comunidades…" /></label><nav className="switcher-results" aria-label="Resultados de navegación">{entries.map((entry) => <Link key={entry.id} to={entry.url} onClick={() => { useLive.getState().set({ mobileSidebar: false }); onClose(); }}><span>{entry.label}</span><small>{entry.description}</small></Link>)}{entries.length === 0 && <p className="p-3 text-sm text-fg-muted">No encontramos coincidencias.</p>}</nav><button className="btn-ghost mt-3" onClick={onClose}>Cerrar</button></Modal>;
}
