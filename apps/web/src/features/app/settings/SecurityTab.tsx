import type { BackupCodes, TwoFactorSetup } from '@ezydc/shared';
import { type FormEvent, useState } from 'react';
import { api } from '../../../lib/api';
import { useAuth } from '../../../stores/auth';
import { FieldError } from '../modals/AddServerModal';
import { SessionsPanel } from './SessionsPanel';
import { SettingsHeader } from './SettingsShell';

type Step =
  | { kind: 'idle' }
  | { kind: 'password' }
  | { kind: 'scan'; setup: TwoFactorSetup }
  | { kind: 'codes'; codes: string[] }
  | { kind: 'disable' }
  | { kind: 'regenerate' };

export function SecurityTab() {
  const user = useAuth((s) => s.user)!;
  const setUser = useAuth((s) => s.setUser);
  const [step, setStep] = useState<Step>({ kind: 'idle' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [revokeOtherSessions, setRevokeOtherSessions] = useState(true);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setBusy(false);
    }
  }
  const field = (e: FormEvent<HTMLFormElement>, name: string) => String(new FormData(e.currentTarget).get(name) ?? '');

  return (
    <>
      <SettingsHeader title="Seguridad">Protección de tu cuenta, contraseña y dispositivos conectados.</SettingsHeader>
      <section className="card settings-card">
      <h2 className="flex items-center justify-between gap-3">Verificación en dos pasos{user.totpEnabled ? <span className="tag tag-accent">Activada</span> : <span className="tag">Desactivada</span>}</h2>
      <p className="hint">Además de tu contraseña, te pediremos un código de una app como Google Authenticator, Aegis o 1Password.</p>
      {error && <FieldError>{error}</FieldError>}

      {step.kind === 'idle' &&
        (user.totpEnabled ? (
          <div className="flex flex-wrap gap-2">
            <button className="btn-secondary" onClick={() => setStep({ kind: 'regenerate' })}>
              Nuevos códigos de respaldo
            </button>
            <button className="btn-outline-danger" onClick={() => setStep({ kind: 'disable' })}>
              Desactivar
            </button>
          </div>
        ) : (
          <button className="btn-primary justify-self-start" onClick={() => setStep({ kind: 'password' })}>
            Activar
          </button>
        ))}

      {step.kind === 'password' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const password = field(e, 'password');
            void run(async () => {
              const setup = await api<TwoFactorSetup>('/auth/2fa/setup', { method: 'POST', body: { password } });
              setStep({ kind: 'scan', setup });
            });
          }}
        >
          <Label text="Confirma tu contraseña">
            <input name="password" type="password" autoComplete="current-password" autoFocus required className="input" />
          </Label>
          <Actions busy={busy} label="Continuar" onCancel={() => setStep({ kind: 'idle' })} />
        </form>
      )}

      {step.kind === 'scan' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const code = field(e, 'code');
            void run(async () => {
              const { codes } = await api<BackupCodes>('/auth/2fa/enable', { method: 'POST', body: { code, revokeOtherSessions } });
              setUser({ ...user, totpEnabled: true });
              setStep({ kind: 'codes', codes });
            });
          }}
        >
          <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-fg-muted">
            <li>Escanea el código QR con tu app de autenticación.</li>
            <li>Escribe el código de 6 dígitos que te muestra.</li>
          </ol>
          <div className="mb-4 flex flex-col items-start gap-4 sm:flex-row">
            {/* SVG generado por el servidor; se usa como imagen (no se inyecta en el DOM). */}
            <img
              src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(step.setup.qrSvg)}`}
              alt="Código QR para tu app de autenticación"
              width={176}
              height={176}
              className="rounded-lg bg-white p-2"
            />
            <div className="min-w-0 text-sm">
              <p className="mb-1 text-fg-muted">¿No puedes escanear? Introduce esta clave a mano:</p>
              <code className="block rounded bg-surface-0 px-2 py-1.5 font-mono text-xs break-all select-all">
                {step.setup.secret.match(/.{1,4}/g)?.join(' ')}
              </code>
            </div>
          </div>
          <Label text="Código de verificación">
            <CodeInput />
          </Label>
          <label className="mb-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={revokeOtherSessions} onChange={(e) => setRevokeOtherSessions(e.target.checked)} />Cerrar las demás sesiones al activar</label>
          <Actions busy={busy} label="Activar" onCancel={() => setStep({ kind: 'idle' })} />
        </form>
      )}

      {step.kind === 'codes' && <BackupCodesView codes={step.codes} onDone={() => setStep({ kind: 'idle' })} />}

      {step.kind === 'regenerate' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const code = field(e, 'code');
            void run(async () => {
              const { codes } = await api<BackupCodes>('/auth/2fa/backup-codes', { method: 'POST', body: { code } });
              setStep({ kind: 'codes', codes });
            });
          }}
        >
          <p className="mb-4 text-sm text-fg-muted">Los códigos anteriores dejarán de funcionar.</p>
          <Label text="Código de tu app">
            <CodeInput />
          </Label>
          <Actions busy={busy} label="Generar" onCancel={() => setStep({ kind: 'idle' })} />
        </form>
      )}

      {step.kind === 'disable' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const password = field(e, 'password');
            const code = field(e, 'code');
            void run(async () => {
              await api('/auth/2fa/disable', { method: 'POST', body: { password, code } });
              setUser({ ...user, totpEnabled: false });
              setStep({ kind: 'idle' });
            });
          }}
        >
          <Label text="Contraseña">
            <input name="password" type="password" autoComplete="current-password" autoFocus required className="input" />
          </Label>
          <Label text="Código de tu app o de respaldo">
            <CodeInput allowBackup />
          </Label>
          <Actions busy={busy} label="Desactivar" danger onCancel={() => setStep({ kind: 'idle' })} />
        </form>
      )}
      </section>
      <SessionsPanel />
    </>
  );
}

function BackupCodesView({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const text = codes.join('\n');
  const download = () => {
    const url = URL.createObjectURL(new Blob([`Códigos de respaldo de ezyDC (cada uno sirve una vez)\n\n${text}\n`], { type: 'text/plain' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'ezydc-codigos-respaldo.txt' });
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div>
      <p className="notice notice-warn mb-3">
        Guárdalos en un lugar seguro: <strong>no volverás a verlos</strong>. Cada código sirve una sola vez si pierdes el móvil.
      </p>
      <ul className="mb-4 grid grid-cols-2 gap-2 rounded-lg bg-surface-0 p-4 font-mono text-sm">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button className="btn-secondary" onClick={() => void navigator.clipboard.writeText(text)}>
          Copiar
        </button>
        <button className="btn-secondary" onClick={download}>
          Descargar .txt
        </button>
        <button className="btn-primary" onClick={onDone}>
          Ya los guardé
        </button>
      </div>
    </div>
  );
}

function CodeInput({ allowBackup }: { allowBackup?: boolean }) {
  return (
    <input
      name="code"
      required
      autoComplete="one-time-code"
      inputMode={allowBackup ? 'text' : 'numeric'}
      maxLength={allowBackup ? 24 : 6}
      placeholder={allowBackup ? '123456 o abcde-12345' : '123456'}
      className="input max-w-56 font-mono tracking-widest"
    />
  );
}

function Label({ text, children }: { text: string; children: React.ReactNode }) {
  return (
    <label className="field mb-4">
      <span>{text}</span>
      {children}
    </label>
  );
}

function Actions({ busy, label, danger, onCancel }: { busy: boolean; label: string; danger?: boolean; onCancel: () => void }) {
  return (
    <div className="flex gap-2">
      <button className={danger ? 'btn-danger' : 'btn-primary'} disabled={busy}>
        {label}
      </button>
      <button type="button" className="btn-secondary" onClick={onCancel}>
        Cancelar
      </button>
    </div>
  );
}
