import { useEffect, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { FieldError } from '../modals/AddServerModal';
import { desktop, desktopNotice, useDesktopNotices } from '../../../lib/desktop';
import { SettingsHeader, SwitchRow, Toggle } from './SettingsShell';
import { disablePush, enablePush, getPushState, testPushNotice, type PushState } from '../../../lib/push';

const TEXT: Record<PushState, string> = {
  on: 'Activadas en este navegador. Te avisaremos de menciones y mensajes directos cuando no tengas ezyDC abierto.',
  off: 'Desactivadas en este navegador.',
  denied: 'El navegador tiene bloqueadas las notificaciones de este sitio. Actívalas desde el candado de la barra de direcciones y vuelve aquí.',
  unsupported: 'Este navegador no admite notificaciones push. En iPhone/iPad, primero añade ezyDC a la pantalla de inicio.',
  unconfigured: 'El servidor no tiene configuradas las notificaciones push (faltan las claves VAPID).',
};

export const NotificationsTab = () => (desktop ? <DesktopNotices /> : <PushNotices />);

function DesktopNotices() {
  const { on, set } = useDesktopNotices();
  return (
    <>
      <SettingsHeader title="Notificaciones">Cómo y cuándo te avisamos fuera de la app.</SettingsHeader>
      <section className="card settings-card">
        <SwitchRow title="Avisos de Windows" checked={on} onChange={set}>Menciones, mensajes directos y solicitudes de amistad cuando ezyDC no está delante.</SwitchRow>
        <button type="button" className="btn-secondary btn-sm justify-self-start" disabled={!on} onClick={() => desktopNotice({ title: 'ezyDC', body: 'Windows puede mostrar los avisos de ezyDC.', tag: 'ezydc-test', onOpen: () => {}, test: true })}>Probar aviso</button>
      </section>
      <p className="notice"><Icon name="info" />Los canales y comunidades que silencies no avisan. Tampoco avisamos si tu estado es «No molestar».</p>
    </>
  );
}

function PushNotices() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getPushState().then(setState, () => setState('unsupported'));
  }, []);

  async function toggle() {
    setBusy(true);
    setError(null);
    try {
      setState(state === 'on' ? await disablePush() : await enablePush());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cambiar');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SettingsHeader title="Notificaciones">Cómo y cuándo te avisamos fuera de la app.</SettingsHeader>
      <section className="card settings-card">
        <div className="switch-row">
          <div>
            <h2>Notificaciones push</h2>
            <p className="hint">{state ? TEXT[state] : 'Comprobando…'}</p>
          </div>
          {(state === 'on' || state === 'off') && (
            <Toggle label="Notificaciones push" checked={state === 'on'} disabled={busy} onChange={() => void toggle()} />
          )}
        </div>
        {state === 'on' && <button type="button" className="btn-secondary btn-sm justify-self-start" onClick={() => {
          setError(null);
          void testPushNotice().catch((e) => setError(e instanceof Error ? e.message : 'No se pudo mostrar el aviso'));
        }}>Probar aviso</button>}
        {error && <FieldError>{error}</FieldError>}
      </section>
      <p className="notice"><Icon name="info" />Los canales y comunidades que silencies no avisan. Si tienes ezyDC abierto en alguna pestaña, el aviso llega solo dentro de la app.</p>
    </>
  );
}
