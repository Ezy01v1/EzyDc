import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '../../../lib/api';
import { useAuth } from '../../../stores/auth';

interface Session { id: string; current: boolean; userAgent: string | null; ip: string | null; lastUsedAt: string }

export function SessionsPanel() {
  const qc = useQueryClient();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const totp = useAuth((s) => s.user?.totpEnabled);
  const { data: sessions, error } = useQuery({ queryKey: ['sessions'], queryFn: () => api<Session[]>('/auth/sessions') });
  async function revoke(id?: string) {
    setBusy(true);
    try {
      await api(id ? `/auth/sessions/${id}` : '/auth/sessions/revoke-others', { method: id ? 'DELETE' : 'POST' });
      await qc.invalidateQueries({ queryKey: ['sessions'] });
      setMessage('Sesiones cerradas');
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Error'); }
    finally { setBusy(false); }
  }
  async function change(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    try {
      await api('/auth/password', { method: 'POST', body: { password: data.get('password'), newPassword: data.get('newPassword'), ...(totp ? { code: data.get('code') } : {}) } });
      form.reset();
      setMessage('Contraseña cambiada. Se cerraron las demás sesiones.');
      await qc.invalidateQueries({ queryKey: ['sessions'] });
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Error'); }
    finally { setBusy(false); }
  }
  return <section className="mt-8 border-t border-surface-3 pt-6">
    <h2 className="mb-4 text-lg font-bold">Contraseña y sesiones</h2>
    <form onSubmit={(e) => void change(e)} className="mb-6 space-y-3">
      <label className="block">Contraseña actual<input name="password" type="password" autoComplete="current-password" required maxLength={128} className="input" /></label>
      <label className="block">Nueva contraseña<input name="newPassword" type="password" autoComplete="new-password" required minLength={8} maxLength={128} className="input" /></label>
      {totp && <label className="block">Código 2FA o de respaldo<input name="code" autoComplete="one-time-code" required className="input" /></label>}
      <button className="btn-primary" disabled={busy}>Cambiar contraseña</button>
    </form>
    <h3 className="mb-3 font-semibold">Sesiones activas</h3>
    {error && <p role="alert">{error.message}</p>}
    <ul className="space-y-3">{sessions?.map((s) => <li key={s.id} className="rounded bg-surface-1 p-3 text-sm">
      <p className="break-words">{s.userAgent ?? 'Dispositivo desconocido'}{s.current ? ' · Esta sesión' : ''}</p>
      <p className="text-fg-muted">{s.ip} · {new Date(s.lastUsedAt).toLocaleString()}</p>
      {!s.current && <button className="btn-ghost text-danger" disabled={busy} onClick={() => void revoke(s.id)}>Cerrar sesión</button>}
    </li>)}</ul>
    <button className="btn-ghost mt-3" disabled={busy} onClick={() => void revoke()}>Cerrar las demás sesiones</button>
    {message && <p role="status" className="mt-3 text-sm">{message}</p>}
  </section>;
}
