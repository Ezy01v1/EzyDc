import type { DmChannelDto, RelationshipDto, ServerListItem } from '@ezydc/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Avatar } from '../../components/Avatar';
import { Icon, type IconName } from '../../components/Icon';
import { Logo } from '../../components/Logo';
import { Menu, MenuItem } from '../../components/Menu';
import { api } from '../../lib/api';
import { displayName } from '../../lib/format';
import { qk } from '../../lib/queryClient';
import { mentionCount, useReadIndex } from '../../lib/unread';
import { useAuth } from '../../stores/auth';
import { useLive } from '../../stores/live';
import { openSettings } from '../../stores/ui';
import { logout } from './logout';

type Section = 'inicio' | 'comunidades' | 'salas' | 'amigos';
const ITEMS: { id: Section; to: string; label: string; icon: IconName }[] = [
  { id: 'inicio', to: '/channels/@me', label: 'Inicio', icon: 'home' },
  { id: 'comunidades', to: '/comunidades', label: 'Comunidades', icon: 'groups' },
  { id: 'salas', to: '/salas', label: 'Salas', icon: 'headphones' },
  { id: 'amigos', to: '/amigos', label: 'Amigos', icon: 'group' },
];

function useSection(inVoiceRoom: boolean): Section | null {
  const { pathname } = useLocation();
  if (inVoiceRoom || pathname.startsWith('/salas')) return 'salas';
  if (pathname.startsWith('/buscar')) return null;
  if (pathname.startsWith('/amigos')) return 'amigos';
  if (pathname.startsWith('/comunidades') || (pathname.startsWith('/channels/') && !pathname.startsWith('/channels/@me'))) return 'comunidades';
  return 'inicio';
}

function useBadges(servers: ServerListItem[]): Partial<Record<Section, number>> {
  const idx = useReadIndex();
  const { data: dms = [] } = useQuery({ queryKey: qk.dms, queryFn: () => api<DmChannelDto[]>('/users/me/channels') });
  const { data: relationships = [] } = useQuery({ queryKey: qk.relationships, queryFn: () => api<RelationshipDto[]>('/users/me/relationships'), staleTime: 60_000 });
  return {
    amigos: relationships.filter((r) => r.type === 'PENDING_INCOMING').length,
    inicio: dms.reduce((n, d) => n + mentionCount(idx, d.id), 0),
    comunidades: servers.reduce((n, s) => n + s.mentions, 0),
  };
}

const Count = ({ n }: { n?: number }) => (n ? <span className="count" aria-label={`${n} sin leer`}>{n > 99 ? '99+' : n}</span> : null);

export function TopBar({ servers, inVoiceRoom }: { servers: ServerListItem[]; inVoiceRoom: boolean }) {
  const section = useSection(inVoiceRoom);
  const badges = useBadges(servers);
  const navigate = useNavigate();
  const user = useAuth((s) => s.user);
  const connected = useLive((s) => s.connected);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); navigate('/buscar'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);

  return (
    <header className="top-bar">
      <Link to="/channels/@me" className="top-brand" aria-label="ezyDC, ir al inicio"><Logo /></Link>
      <nav className="top-nav" aria-label="Principal">
        {ITEMS.map((i) => (
          <Link key={i.id} to={i.to} aria-current={section === i.id ? 'page' : undefined}>{i.label}<Count n={badges[i.id]} /></Link>
        ))}
      </nav>
      <button type="button" className="top-search" aria-label="Buscar en ezyDC" onClick={() => navigate('/buscar')}>
        <Icon name="search" size={18} /><span>Buscar en ezyDC…</span><kbd>Ctrl K</kbd>
      </button>
      <Menu label="Tu cuenta" trigger={<Avatar user={user} size={32} presence={!connected || user?.status === 'INVISIBLE' ? 'OFFLINE' : user?.status as 'ONLINE' | undefined} />}>
        <div className="menu-heading"><strong>{displayName(user)}</strong><span>@{user?.username}</span></div>
        <MenuItem icon="settings" onClick={() => openSettings()}>Ajustes</MenuItem>
        <MenuItem icon="logout" danger onClick={() => void logout()}>Cerrar sesión</MenuItem>
      </Menu>
    </header>
  );
}

export function TabBar({ servers, inVoiceRoom }: { servers: ServerListItem[]; inVoiceRoom: boolean }) {
  const section = useSection(inVoiceRoom);
  const badges = useBadges(servers);
  return (
    <nav className="tab-bar" aria-label="Principal">
      {ITEMS.map((i) => (
        <Link key={i.id} to={i.to} aria-current={section === i.id ? 'page' : undefined}>
          <span className="tab-icon"><Icon name={i.icon} size={22} /><Count n={badges[i.id]} /></span>
          <span>{i.label}</span>
        </Link>
      ))}
    </nav>
  );
}

/** Aviso cuando se pierde la conexión con el servidor. */
export function OfflineBanner() {
  const connected = useLive((s) => s.connected);
  const everConnected = useLive((s) => s.everConnected);
  if (connected || !everConnected) return null;
  return (
    <div className="offline-banner" role="status">
      <Icon name="wifi_off" size={18} /><span><strong>Sin conexión.</strong> Puedes leer lo ya cargado; volveremos a conectar solos.</span>
    </div>
  );
}
