import type { PresenceStatus, UserPublic } from '@ezydc/shared';
import { displayName, initials } from '../lib/format';

export const PRESENCE_LABEL: Record<PresenceStatus, string> = { ONLINE: 'En línea', IDLE: 'Ausente', DND: 'No molestar', OFFLINE: 'Desconectado' };

export function Avatar({ user, size = 40, presence }: { user: UserPublic | null; size?: number; presence?: PresenceStatus }) {
  return (
    <span className="avatar" style={{ width: size, height: size, borderRadius: Math.max(6, Math.round(size * 0.22)) }}>
      {user?.avatarUrl ? (
        <img src={user.avatarUrl} alt="" loading="lazy" decoding="async" width={size} height={size} />
      ) : (
        <span className="avatar-initials" style={{ fontSize: Math.max(9, size * 0.36) }}>{initials(displayName(user)) || '?'}</span>
      )}
      {presence && <span className="presence-dot" data-presence={presence} style={{ width: Math.max(9, size * 0.27), height: Math.max(9, size * 0.27) }} />}
    </span>
  );
}

/** Icono de comunidad o iniciales. */
export function SpaceIcon({ name, iconUrl, size = 40 }: { name: string; iconUrl: string | null; size?: number }) {
  return (
    <span className="space-icon" style={{ width: size, height: size, fontSize: size * 0.38 }}>
      {iconUrl ? <img src={iconUrl} alt="" loading="lazy" /> : initials(name)}
    </span>
  );
}
