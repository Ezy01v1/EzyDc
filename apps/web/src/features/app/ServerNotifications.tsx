import type { NotificationSettingDto } from '@ezydc/shared';
import { useState } from 'react';
import { api } from '../../lib/api';
import { setSetting, useReadIndex } from '../../lib/unread';
export function ServerNotifications({ serverId }: { serverId: string }) {
  const idx = useReadIndex(); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  async function change(level: NotificationSettingDto['level']) {
    setBusy(true); setError('');
    try { setSetting(await api<NotificationSettingDto>(`/users/me/notification-settings/${serverId}`, { method: 'PUT', body: { level } })); }
    catch (e) { setError(e instanceof Error ? e.message : 'Error'); } finally { setBusy(false); }
  }
  return <label className="block px-2 py-2 text-xs text-fg-muted">Notificaciones
    <select className="input mt-1" disabled={busy} value={idx.settings.get(serverId)?.level ?? 'ALL'} onChange={(e) => void change(e.target.value as NotificationSettingDto['level'])}>
      <option value="ALL">Todos los mensajes</option><option value="MENTIONS">Solo menciones</option><option value="NONE">Nada</option>
    </select>{error && <span role="alert" className="text-danger">{error}</span>}
  </label>;
}
