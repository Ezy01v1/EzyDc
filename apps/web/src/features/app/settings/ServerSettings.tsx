import { hasPermission, Permission, type ServerDetail } from '@ezydc/shared';
import { useState } from 'react';
import { EmojisTab } from './EmojisTab';
import { MembersTab } from './MembersTab';
import { ModerationTab } from './ModerationTab';
import { ServerGeneralTab } from './ServerGeneralTab';
import { RolesTab } from './RolesTab';
import { SettingsShell, type Tab } from './SettingsShell';

type TabId = 'general' | 'moderation' | 'roles' | 'members' | 'emojis';

export default function ServerSettings({ server, onClose }: { server: ServerDetail; onClose: () => void }) {
  const perms = BigInt(server.myPermissions);
  const any = (...flags: bigint[]) => flags.some((f) => hasPermission(perms, f));
  const tabs: Tab<TabId>[] = [
    ...(any(Permission.MANAGE_SERVER) ? [{ id: 'general' as const, label: 'General', icon: 'tune' as const, hint: 'Nombre y descripción' }] : []),
    ...(hasPermission(perms, Permission.MANAGE_ROLES)
      ? [
          { id: 'roles' as const, label: 'Roles', icon: 'shield' as const, hint: 'Jerarquía y permisos' },
          { id: 'members' as const, label: 'Miembros', icon: 'group' as const, hint: 'Quién tiene cada rol' },
        ]
      : []),
    ...(hasPermission(perms, Permission.MANAGE_EMOJIS) ? [{ id: 'emojis' as const, label: 'Emojis', icon: 'mood' as const, hint: 'Emojis propios de la comunidad' }] : []),
    ...(any(Permission.KICK_MEMBERS, Permission.BAN_MEMBERS, Permission.MODERATE_MEMBERS, Permission.MANAGE_SERVER, Permission.VIEW_AUDIT_LOG, Permission.MANAGE_MESSAGES) ? [{ id: 'moderation' as const, label: 'Moderación', icon: 'block' as const, hint: 'Aislar, expulsar y palabras' }] : []),
  ];
  const [tab, setTab] = useState<TabId | null>(null);
  const active = tab ?? tabs[0]?.id;
  return (
    <SettingsShell title="Ajustes de comunidad" heading={server.name} tabs={tabs} active={tab} onTab={setTab} onClose={onClose}>
      {active === 'general' ? <ServerGeneralTab server={server} /> : active === 'moderation' ? <ModerationTab server={server} /> : active === 'roles' ? <RolesTab server={server} /> : active === 'members' ? <MembersTab server={server} /> : <EmojisTab server={server} />}
    </SettingsShell>
  );
}
