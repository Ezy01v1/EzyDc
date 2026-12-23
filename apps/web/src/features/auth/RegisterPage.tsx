import { type AuthResponse, type PublicConfig, RegisterInput } from '@ezydc/shared';
import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { api } from '../../lib/api';
import { useAuth } from '../../stores/auth';
import { Icon } from '../../components/Icon';
import { Splash } from '../../components/Splash';
import { AuthCard, Field, FormError, PasswordField } from './AuthCard';
import { safeNext } from './LoginPage';

const FIELD: Record<string, string> = { email: 'Correo', username: 'Nombre de usuario', password: 'Contraseña', code: 'Código de acceso' };

export default function RegisterPage() {
  const setUser = useAuth((s) => s.setUser);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState('');
  const config = useQuery({ queryKey: ['config'], queryFn: () => api<PublicConfig>('/config'), staleTime: 60_000 });
  // Si no se pudo consultar, se muestra: el servidor lo ignora cuando el registro está abierto.
  const needsCode = config.data ? config.data.registrationCodeRequired : config.isError;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const parsed = RegisterInput.safeParse({
      email: form.get('email'),
      username: form.get('username'),
      password: form.get('password'),
      code: form.get('code') ?? undefined,
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return setError(issue ? `${FIELD[String(issue.path[0])] ?? 'Datos'}: ${issue.message}` : 'Revisa los datos');
    }
    if (needsCode && !parsed.data.code) return setError('Escribe el código de acceso que te dieron.');
    setBusy(true);
    setError(null);
    try {
      const { user } = await api<AuthResponse>('/auth/register', { method: 'POST', body: parsed.data });
      setUser(user);
      navigate(safeNext(params.get('next')), { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear la cuenta. Inténtalo de nuevo.');
    } finally {
      setBusy(false);
    }
  }

  if (config.isPending) return <Splash />;

  return (
    <AuthCard title="Crear cuenta">
      <form className="auth-form" onSubmit={onSubmit} noValidate>
        {needsCode && (
          <Field label="Código de acceso" hint="Te lo da quien te invitó">
            <input name="code" autoComplete="off" autoCapitalize="none" spellCheck={false} required autoFocus maxLength={64} className="input" />
          </Field>
        )}
        <Field label="Nombre de usuario">
          <input name="username" autoComplete="username" autoCapitalize="none" required autoFocus={!needsCode} minLength={2} maxLength={32} className="input" placeholder="tu_usuario" />
        </Field>
        <Field label="Correo electrónico">
          <input name="email" type="email" autoComplete="email" required className="input" placeholder="nombre@correo.com" />
        </Field>
        <PasswordField autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} hint={<small className="requirement" data-ok={password.length >= 8 || undefined}><Icon name={password.length >= 8 ? 'check_circle' : 'info'} size={16} />Mínimo 8 caracteres</small>} />
        {error && <FormError>{error}</FormError>}
        <button className="btn-primary btn-lg" disabled={busy}>
          {busy ? 'Creando…' : 'Crear cuenta'}
        </button>
        <Link to={`/login${params.size ? `?${params}` : ''}`} className="text-button justify-self-center">Ya tengo cuenta</Link>
      </form>
    </AuthCard>
  );
}
