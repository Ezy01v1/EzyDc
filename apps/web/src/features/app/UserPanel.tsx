import { lazy, Suspense, useState } from 'react';
import { clearOfflineCache } from '../../lib/offline';
import { dropPushOnLogout } from '../../lib/push';
import { useNavigate } from 'react-router';
import { Avatar } from '../../components/Avatar';
import { api } from '../../lib/api';
import { displayName } from '../../lib/format';
import { queryClient } from '../../lib/queryClient';
import { disconnectSocket } from '../../lib/socket';
import { useAuth } from '../../stores/auth';
import { useLive } from '../../stores/live';
import { Icon } from '../../components/Icon';

const UserSettings = lazy(() => import('./settings/UserSettings'));

export function UserPanel() {
  const user = useAuth((s) => s.user);
  const setUser = useAuth((s) => s.setUser);
  const latency = useLive((s) => s.latencyMs);
  const connected = useLive((s) => s.connected);
  const navigate = useNavigate();
  const [settings, setSettings] = useState(false);

  async function logout() {
    const id = user?.id;
    await dropPushOnLogout(); // antes de cerrar la sesión: la API aún nos reconoce
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    if (id) await clearOfflineCache(id);
    disconnectSocket();
    queryClient.clear();
    setUser(null);
    navigate('/login', { replace: true });
  }

  if (!user) return null;
  return (
    <div className="user-panel flex items-center gap-2 px-3 py-3">
      <Avatar user={user} size={32} presence={!connected || user.status === 'INVISIBLE' ? 'OFFLINE' : user.status} />
      <div className="min-w-0 flex-1 leading-tight">
        <div className="truncate text-sm font-semibold">{displayName(user)}</div>
        <div className="truncate text-xs text-fg-subtle" title="Latencia del WebSocket">
          {connected ? (latency !== null ? `${latency} ms` : 'Conectado') : 'Reconectando…'}
        </div>
      </div>
      <button onClick={() => setSettings(true)} className="btn-ghost px-2 py-1" title="Ajustes de usuario" aria-label="Ajustes de usuario">
        <Icon name="settings" size={17} />
      </button>
      <button onClick={logout} className="btn-ghost px-2 py-1 text-xs" title="Cerrar sesión" aria-label="Cerrar sesión">
        <Icon name="logout" size={17} />
      </button>
      <Suspense fallback={null}>{settings && <UserSettings onClose={() => setSettings(false)} />}</Suspense>
    </div>
  );
}
