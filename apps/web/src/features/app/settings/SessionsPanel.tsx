import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { ErrorState, ListSkeleton } from '../../../components/States';
import { api } from '../../../lib/api';
import { relativeTime } from '../../../lib/format';
import { useAuth } from '../../../stores/auth';
import { errorText, toast } from '../../../stores/ui';
import { FieldError } from '../modals/AddServerModal';

interface Session { id: string; current: boolean; userAgent: string | null; ip: string | null; lastUsedAt: string }

/** "Chrome en Windows" a partir del user agent. */
export function deviceName(ua: string | null): string {
  if (!ua) return 'Dispositivo desconocido';
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Navegador';
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : null;
  return os ? `${browser} en ${os}` : browser;
}

export function SessionsPanel() {
  const qc = useQueryClient();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const totp = useAuth((s) => s.user?.totpEnabled);
  const sessions = useQuery({ queryKey: ['sessions'], queryFn: () => api<Session[]>('/auth/sessions') });

  async function revoke(id?: string) {
    setBusy(true);
    try {
      await api(id ? `/auth/sessions/${id}` : '/auth/sessions/revoke-others', { method: id ? 'DELETE' : 'POST' });
      await qc.invalidateQueries({ queryKey: ['sessions'] });
      toast(id ? 'Sesión cerrada' : 'Las demás sesiones se han cerrado');
    } catch (e) { toast(errorText(e), 'error'); } finally { setBusy(false); }
  }
  async function change(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    if (data.get('newPassword') !== data.get('repeat')) return setError('Las contraseñas nuevas no coinciden');
    setBusy(true);
    setError('');
    try {
      await api('/auth/password', { method: 'POST', body: { password: data.get('password'), newPassword: data.get('newPassword'), ...(totp ? { code: data.get('code') } : {}) } });
      form.reset();
      toast('Contraseña cambiada. Cerramos las demás sesiones.');
      await qc.invalidateQueries({ queryKey: ['sessions'] });
    } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  }
  return (
    <>
      <section className="card settings-card">
        <h2>Cambiar contraseña</h2>
        <form className="grid gap-4" onSubmit={(e) => void change(e)}>
          <label className="field"><span>Contraseña actual</span><input name="password" type="password" autoComplete="current-password" required maxLength={128} className="input" /></label>
          <div className="two-columns">
            <label className="field"><span>Nueva contraseña</span><input name="newPassword" type="password" autoComplete="new-password" required minLength={8} maxLength={128} className="input" placeholder="Mínimo 8 caracteres" /></label>
            <label className="field"><span>Repítela</span><input name="repeat" type="password" autoComplete="new-password" required minLength={8} maxLength={128} className="input" /></label>
          </div>
          {totp && <label className="field"><span>Código en dos pasos o de respaldo</span><input name="code" autoComplete="one-time-code" required className="input" /></label>}
          {error && <FieldError>{error}</FieldError>}
          <button className="btn-primary justify-self-start" disabled={busy}>Cambiar contraseña</button>
        </form>
      </section>
      <section className="card settings-card">
        <h2>Sesiones abiertas</h2>
        {sessions.isPending ? <ListSkeleton rows={2} /> : sessions.error ? <ErrorState error={sessions.error} onRetry={() => void sessions.refetch()} /> : (
          <ul>{sessions.data.map((s) => (
            <li key={s.id} className="person-row"><span className="glyph glyph-sm"><Icon name="devices" size={18} /></span>
              <span className="min-w-0 flex-1"><strong className="block truncate" title={s.userAgent ?? undefined}>{deviceName(s.userAgent)}</strong><small>{s.current ? 'Activa ahora' : `Última actividad ${relativeTime(s.lastUsedAt)}`}{s.ip && ` · ${s.ip}`}</small></span>
              {s.current ? <span className="tag tag-accent">Esta sesión</span> : <button className="btn-secondary btn-sm" disabled={busy} onClick={() => void revoke(s.id)}>Cerrar sesión</button>}</li>))}</ul>
        )}
        {(sessions.data?.length ?? 0) > 1 && <button className="btn-outline-danger" disabled={busy} onClick={() => void revoke()}><Icon name="logout" size={18} />Cerrar las demás sesiones</button>}
      </section>
    </>
  );
}
