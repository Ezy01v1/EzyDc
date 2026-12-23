import { useState } from 'react';
import { Avatar } from '../../../components/Avatar';
import { Icon } from '../../../components/Icon';
import { displayName } from '../../../lib/format';
import { useAuth } from '../../../stores/auth';
import { type SettingsTab, useUi } from '../../../stores/ui';
import { logout } from '../logout';
import { AppearanceTab } from './AppearanceTab';
import { NotificationsTab } from './NotificationsTab';
import { ProfileTab } from './ProfileTab';
import { SecurityTab } from './SecurityTab';
import { SettingsShell, type Tab } from './SettingsShell';
import { VoiceTab } from './VoiceTab';

const TABS: Tab<SettingsTab>[] = [
  { id: 'profile', label: 'Perfil', icon: 'person', hint: 'Nombre, avatar, estado y sobre mí' },
  { id: 'security', label: 'Seguridad', icon: 'shield', hint: 'Dos pasos, contraseña y sesiones' },
  { id: 'voice', label: 'Voz y vídeo', icon: 'headphones', hint: 'Micrófono, cámara y pantalla' },
  { id: 'notifications', label: 'Notificaciones', icon: 'notifications', hint: 'Avisos del navegador' },
  { id: 'appearance', label: 'Apariencia', icon: 'palette', hint: 'Tema, acento y tamaño de texto' },
];

export default function UserSettings({ onClose }: { onClose: () => void }) {
  const initial = useUi((s) => s.settings);
  const [tab, setTab] = useState<SettingsTab | null>(initial === 'menu' ? null : initial);
  const user = useAuth((s) => s.user);
  const active = tab ?? 'profile';
  return (
    <SettingsShell
      title="Ajustes de usuario"
      tabs={TABS}
      active={tab}
      onTab={setTab}
      onClose={onClose}
      intro={<div className="card settings-me only-mobile"><Avatar user={user} size={48} /><span className="min-w-0"><strong className="block truncate">{displayName(user)}</strong><small>@{user?.username}</small></span></div>}
      footer={<button className="settings-logout" onClick={() => { onClose(); void logout(); }}><Icon name="logout" size={20} />Cerrar sesión</button>}
    >
      {active === 'profile' ? <ProfileTab /> : active === 'security' ? <SecurityTab /> : active === 'voice' ? <VoiceTab /> : active === 'notifications' ? <NotificationsTab /> : <AppearanceTab />}
    </SettingsShell>
  );
}
