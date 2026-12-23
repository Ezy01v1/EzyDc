import { hasPermission, Permission, type ServerDetail } from '@ezydc/shared';
import { useState } from 'react';
import { EmojisTab } from './EmojisTab';
import { MembersTab } from './MembersTab';
import { RolesTab } from './RolesTab';
import { SettingsShell, type Tab } from './SettingsShell';

type TabId = 'roles' | 'members' | 'emojis';

export default function ServerSettings({ server, onClose }: { server: ServerDetail; onClose: () => void }) {
  const perms = BigInt(server.myPermissions);
  const tabs: Tab<TabId>[] = [
    ...(hasPermission(perms, Permission.MANAGE_ROLES)
      ? [
          { id: 'roles' as const, label: 'Roles', icon: 'shield' as const, hint: 'Jerarquía y permisos' },
          { id: 'members' as const, label: 'Miembros', icon: 'group' as const, hint: 'Quién tiene cada rol' },
        ]
      : []),
    ...(hasPermission(perms, Permission.MANAGE_EMOJIS) ? [{ id: 'emojis' as const, label: 'Emojis', icon: 'mood' as const, hint: 'Emojis propios de la comunidad' }] : []),
  ];
  const [tab, setTab] = useState<TabId | null>(null);
  const active = tab ?? tabs[0]?.id;
  return (
    <SettingsShell title="Ajustes de comunidad" heading={server.name} tabs={tabs} active={tab} onTab={setTab} onClose={onClose}>
      {active === 'roles' ? <RolesTab server={server} /> : active === 'members' ? <MembersTab server={server} /> : <EmojisTab server={server} />}
    </SettingsShell>
  );
}
