import { type AuthResponse, LoginInput, type LoginResponse, type PublicConfig, type UserSelf } from '@ezydc/shared';
import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { api } from '../../lib/api';
import { useAuth } from '../../stores/auth';
import { AuthCard, Field, FormError, PasswordField } from './AuthCard';

export default function LoginPage() {
  const setUser = useAuth((s) => s.setUser);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const config = useQuery({ queryKey: ['config'], queryFn: () => api<PublicConfig>('/config'), staleTime: 60_000 });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Ticket del primer paso cuando la cuenta tiene 2FA. */
  const [ticket, setTicket] = useState<string | null>(null);
  const [useBackup, setUseBackup] = useState(false);

  function done(user: UserSelf) {
    setUser(user);
    navigate(safeNext(params.get('next')), { replace: true });
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const parsed = LoginInput.safeParse({ email: form.get('email'), password: form.get('password') });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Datos inválidos');
    setBusy(true);
    setError(null);
    try {
      const res = await api<LoginResponse>('/auth/login', { method: 'POST', body: parsed.data });
      if ('mfaRequired' in res) setTicket(res.ticket);
      else done(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo entrar. Inténtalo de nuevo.');
    } finally {
      setBusy(false);
    }
  }

  async function onSubmitCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get('code') ?? '').trim();
    if (!code) return;
    setBusy(true);
    setError(null);
    try {
      const { user } = await api<AuthResponse>('/auth/login/2fa', { method: 'POST', body: { ticket, code } });
      done(user);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error';
      setError(msg);
      // Ticket caducado o agotado: vuelta al primer paso.
      if (/caduc|Demasiados/i.test(msg)) setTicket(null);
    } finally {
      setBusy(false);
    }
  }

  if (ticket) {
    return (
      <AuthCard
        title="Verificación en dos pasos"
        subtitle={useBackup ? 'Introduce uno de tus códigos de respaldo' : 'Introduce el código de 6 dígitos de tu app de autenticación'}
      >
        <form className="auth-form" onSubmit={onSubmitCode} noValidate>
          <Field label={useBackup ? 'Código de respaldo' : 'Código'}>
            <input
              key={String(useBackup)}
              name="code"
              autoFocus
              required
              autoComplete="one-time-code"
              inputMode={useBackup ? 'text' : 'numeric'}
              pattern={useBackup ? undefined : '[0-9]*'}
              maxLength={useBackup ? 24 : 6}
              placeholder={useBackup ? 'abcde-12345' : '123456'}
              className={`input code-input ${useBackup ? 'code-backup' : ''}`}
            />
          </Field>
          {error && <FormError>{error}</FormError>}
          <button className="btn-primary btn-lg" disabled={busy}>
            {busy ? 'Verificando…' : 'Verificar'}
          </button>
          <div className="flex justify-between">
            <button type="button" className="text-button" onClick={() => (setUseBackup((v) => !v), setError(null))}>
              {useBackup ? 'Usar la app de autenticación' : 'Usar un código de respaldo'}
            </button>
            <button type="button" className="text-button" onClick={() => (setTicket(null), setError(null))}>
              Volver
            </button>
          </div>
        </form>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Entrar">
      <form className="auth-form" onSubmit={onSubmit} noValidate>
        <Field label="Correo electrónico">
          <input name="email" type="email" autoComplete="email" required autoFocus className="input" placeholder="nombre@correo.com" />
        </Field>
        <PasswordField autoComplete="current-password" required aria-invalid={!!error} />
        {error && <FormError>{error}</FormError>}
        <button className="btn-primary btn-lg" disabled={busy}>
          {busy ? 'Entrando…' : 'Entrar'}
        </button>
        <Link to={`/register${params.size ? `?${params}` : ''}`} className="text-button justify-self-center">Crear cuenta</Link>
        {config.data?.passwordResetEnabled && <Link to="/recuperar" className="text-button justify-self-center">Olvidé mi contraseña</Link>}
      </form>
    </AuthCard>
  );
}

/** Evita open-redirects: solo rutas internas. */
export function safeNext(next: string | null): string {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/channels/@me';
}
