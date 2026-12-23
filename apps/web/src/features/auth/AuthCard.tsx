import type { ReactNode } from 'react';
import { useState } from 'react';
import { Icon } from '../../components/Icon';
import { Logo } from '../../components/Logo';

export function AuthLayout({ children }: { children: ReactNode }) {
  return <div className="auth"><header><Logo size={30} /></header><main>{children}</main></div>;
}

export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return <AuthLayout><section className="card auth-card"><h1>{title}</h1>{subtitle && <p className="hint">{subtitle}</p>}{children}</section></AuthLayout>;
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}

export function PasswordField({ label = 'Contraseña', hint, ...input }: { label?: string; hint?: ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) {
  const [shown, setShown] = useState(false);
  return (
    <div className="field">
      <label htmlFor="password">{label}</label>
      <span className="input-with-button"><input id="password" name="password" {...input} type={shown ? 'text' : 'password'} className="input" /><button type="button" className="icon-button" aria-label={shown ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={shown} onClick={() => setShown(!shown)}><Icon name={shown ? 'visibility_off' : 'visibility'} /></button></span>
      {hint}
    </div>
  );
}

export const FormError = ({ children }: { children: string }) => <p className="notice notice-danger" role="alert"><Icon name="error" />{children}</p>;
