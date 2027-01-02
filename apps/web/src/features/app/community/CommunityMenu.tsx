import { hasPermission, type NotificationSettingDto, Permission, type ServerDetail } from '@ezydc/shared';
import { useQueryClient } from '@tanstack/react-query';
import { lazy, type ReactNode, Suspense, useState } from 'react';
import { useNavigate } from 'react-router';
import { Menu, MenuItem } from '../../../components/Menu';
import { api } from '../../../lib/api';
import { isMuted, setSetting, toggleMute, useReadIndex } from '../../../lib/unread';
import { useAuth } from '../../../stores/auth';
import { useCallStore } from '../../../stores/call';
import { errorText, toast } from '../../../stores/ui';
import { CreateChannelModal } from '../modals/CreateChannelModal';
import { InviteModal } from '../modals/InviteModal';
import { leaveServer } from './actions';

const ServerSettings = lazy(() => import('../settings/ServerSettings'));
const LEVELS: { id: NotificationSettingDto['level']; label: string }[] = [
  { id: 'ALL', label: 'Todos los mensajes' },
  { id: 'MENTIONS', label: 'Solo menciones' },
  { id: 'NONE', label: 'Nada' },
];

/** Acciones de la comunidad: invitar, crear canal, ajustes, avisos y salir. */
export function CommunityMenu({ server, trigger, align }: { server: ServerDetail; trigger?: ReactNode; align?: 'start' | 'end' }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const me = useAuth((s) => s.user?.id);
  const idx = useReadIndex();
  const [dialog, setDialog] = useState<'invite' | 'channel' | 'settings' | null>(null);
  const perms = BigInt(server.myPermissions);
  const can = (p: bigint) => hasPermission(perms, p);
  const muted = isMuted(idx, server.id);
  const level = idx.settings.get(server.id)?.level ?? 'ALL';
  const isOwner = server.ownerId === me;

  async function setLevel(next: NotificationSettingDto['level']) {
    try { setSetting(await api<NotificationSettingDto>(`/users/me/notification-settings/${server.id}`, { method: 'PUT', body: { level: next } })); } catch (e) { toast(errorText(e), 'error'); }
  }
  async function leave() {
    if (!(await leaveServer(qc, server, isOwner))) return;
    if (useCallStore.getState().active?.serverId === server.id) useCallStore.getState().leave();
    navigate('/comunidades', { replace: true });
  }
  return (
    <>
      <Menu label={`Opciones de ${server.name}`} trigger={trigger} align={align}>
        {can(Permission.CREATE_INVITE) && <MenuItem icon="person_add" onClick={() => setDialog('invite')}>Invitar personas</MenuItem>}
        {can(Permission.MANAGE_CHANNELS) && <MenuItem icon="add" onClick={() => setDialog('channel')}>Crear canal</MenuItem>}
        {[Permission.MANAGE_SERVER, Permission.MANAGE_ROLES, Permission.MANAGE_EMOJIS, Permission.KICK_MEMBERS, Permission.BAN_MEMBERS, Permission.MODERATE_MEMBERS, Permission.VIEW_AUDIT_LOG].some(can) && <MenuItem icon="settings" onClick={() => setDialog('settings')}>Ajustes de la comunidad</MenuItem>}
        <MenuItem icon={muted ? 'notifications' : 'notifications_off'} onClick={() => void toggleMute(server.id, !muted)}>{muted ? 'Dejar de silenciar' : 'Silenciar'}</MenuItem>
        <p className="menu-label">Avisarme de</p>
        {LEVELS.map((l) => <MenuItem key={l.id} checked={level === l.id} onClick={() => void setLevel(l.id)}>{l.label}</MenuItem>)}
        <hr />
        <MenuItem icon={isOwner ? 'delete' : 'logout'} danger onClick={() => void leave()}>{isOwner ? 'Eliminar comunidad' : 'Salir de la comunidad'}</MenuItem>
      </Menu>
      {dialog === 'invite' && <InviteModal serverId={server.id} serverName={server.name} channels={server.channels} onClose={() => setDialog(null)} />}
      {dialog === 'channel' && <CreateChannelModal server={server} parentId={server.channels.find((c) => c.type === 'CATEGORY')?.id ?? null} onClose={() => setDialog(null)} />}
      <Suspense fallback={null}>{dialog === 'settings' && <ServerSettings server={server} onClose={() => setDialog(null)} />}</Suspense>
    </>
  );
}
