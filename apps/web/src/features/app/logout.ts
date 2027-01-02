import { api } from '../../lib/api';
import { clearOfflineCache } from '../../lib/offline';
import { clearRings } from '../../stores/ring';
import { clearDrafts } from '../../lib/personal';
import { dropPushOnLogout } from '../../lib/push';
import { queryClient } from '../../lib/queryClient';
import { disconnectSocket } from '../../lib/socket';
import { useAuth } from '../../stores/auth';

export async function logout(): Promise<void> {
  const id = useAuth.getState().user?.id;
  await dropPushOnLogout(); // antes de cerrar la sesión: la API aún nos reconoce
  await api('/auth/logout', { method: 'POST' }).catch(() => {});
  if (id) clearDrafts(id);
  clearRings();
  if (id) await clearOfflineCache(id);
  disconnectSocket();
  queryClient.clear();
  useAuth.getState().setUser(null); // RequireAuth lleva al acceso
}
