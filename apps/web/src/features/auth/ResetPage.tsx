import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../../lib/api';
import { errorText } from '../../stores/ui';
import { AuthCard, Field, FormError, PasswordField } from './AuthCard';

/** /recuperar pide el correo; /recuperar#token pone la contraseña nueva. */
export default function ResetPage() {
  const [token] = useState(() => location.hash.slice(1));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const password = String(form.get('password') ?? '');
    if (token && password.length < 8) return setError('La contraseña necesita al menos 8 caracteres');
    setBusy(true);
    setError(null);
    try {
      await (token ? api('/auth/reset', { method: 'POST', body: { token, password } }) : api('/auth/forgot', { method: 'POST', body: { email: form.get('email') } }));
      if (token) history.replaceState(null, '', location.pathname);
      setDone(true);
    } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  }

  if (done) {
    return token
      ? <AuthCard title="Contraseña cambiada" subtitle="Hemos cerrado todas tus sesiones. Entra con la contraseña nueva."><Link className="btn-primary btn-lg" to="/login">Entrar</Link></AuthCard>
      : <AuthCard title="Revisa tu correo" subtitle="Si hay una cuenta con ese correo, te llegará un enlace que vale 30 minutos. Mira también en no deseados."><Link className="btn-secondary" to="/login">Volver</Link></AuthCard>;
  }
  return (
    <AuthCard title={token ? 'Contraseña nueva' : 'Recuperar contraseña'} subtitle={token ? undefined : 'Te enviaremos un enlace para poner una nueva.'}>
      <form className="auth-form" onSubmit={(e) => void submit(e)}>
        {token ? <PasswordField label="Contraseña nueva" autoComplete="new-password" required minLength={8} autoFocus /> : <Field label="Correo electrónico"><input name="email" type="email" autoComplete="email" required autoFocus className="input" placeholder="nombre@correo.com" /></Field>}
        {error && <FormError>{error}</FormError>}
        <button className="btn-primary btn-lg" disabled={busy}>{busy ? 'Un momento…' : token ? 'Guardar contraseña' : 'Enviar enlace'}</button>
        <Link to="/login" className="text-button justify-self-center">Volver a entrar</Link>
      </form>
    </AuthCard>
  );
}
