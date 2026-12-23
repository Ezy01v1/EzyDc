import { UpdateProfileInput, type UserSelf, type UserStatus } from '@ezydc/shared';
import { type FormEvent, useState } from 'react';
import { Avatar } from '../../../components/Avatar';
import { Icon } from '../../../components/Icon';
import { api } from '../../../lib/api';
import { displayName } from '../../../lib/format';
import { useAuth } from '../../../stores/auth';
import { errorText, toast } from '../../../stores/ui';
import { FieldError } from '../modals/AddServerModal';
import { ProfileImages } from './ProfileImages';
import { SettingsHeader } from './SettingsShell';

const STATUSES: { id: UserStatus; label: string; dot: string }[] = [
  { id: 'ONLINE', label: 'En línea', dot: 'ONLINE' },
  { id: 'IDLE', label: 'Ausente', dot: 'IDLE' },
  { id: 'DND', label: 'No molestar', dot: 'DND' },
  { id: 'INVISIBLE', label: 'Invisible', dot: 'OFFLINE' },
];
const draftOf = (u: UserSelf) => ({ displayName: u.displayName ?? '', customStatus: u.customStatus ?? '', bio: u.bio ?? '', status: u.status });

export function ProfileTab() {
  const user = useAuth((s) => s.user)!;
  const [draft, setDraft] = useState(() => draftOf(user));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const saved = draftOf(user);
  const dirty = (Object.keys(saved) as (keyof typeof saved)[]).some((k) => saved[k] !== draft[k]);
  const edit = (p: Partial<typeof draft>) => { setDraft({ ...draft, ...p }); setError(''); };

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = UpdateProfileInput.safeParse({ displayName: draft.displayName.trim() || null, bio: draft.bio || null, customStatus: draft.customStatus || null, status: draft.status });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Revisa los datos');
    setBusy(true);
    try {
      const next = await api<UserSelf>('/users/me', { method: 'PATCH', body: parsed.data });
      useAuth.getState().setUser(next);
      setDraft(draftOf(next));
      toast('Perfil guardado');
    } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  }
  return (
    <form onSubmit={(e) => void onSubmit(e)}>
      <SettingsHeader title="Perfil">Así te ven en tus comunidades y conversaciones.</SettingsHeader>
      <section className="card settings-card"><h2>Imagen y cabecera</h2><ProfileImages /></section>
      <section className="card settings-card">
        <h2>Identidad y presencia</h2>
        <label className="field"><span>Nombre visible</span><input className="input" maxLength={32} value={draft.displayName} placeholder={user.username} onChange={(e) => edit({ displayName: e.target.value })} /></label>
        <div className="field"><span id="estado">Estado</span><div className="choice-grid choice-four" role="radiogroup" aria-labelledby="estado">{STATUSES.map((s) => <button type="button" key={s.id} role="radio" aria-checked={draft.status === s.id} className="choice" onClick={() => edit({ status: s.id })}><span className="presence-dot presence-static" data-presence={s.dot} />{s.label}</button>)}</div></div>
        <label className="field"><span>Estado personalizado</span><input className="input" maxLength={128} value={draft.customStatus} placeholder="¿Qué estás haciendo?" onChange={(e) => edit({ customStatus: e.target.value })} /></label>
        <label className="field"><span className="flex justify-between">Sobre mí<output>{draft.bio.length} de 190</output></span><textarea className="input resize-none" rows={4} maxLength={190} value={draft.bio} onChange={(e) => edit({ bio: e.target.value })} /></label>
      </section>
      <section className="card settings-card">
        <h2>Vista previa</h2>
        <div className="profile-card">
          <div className="profile-cover">{user.bannerUrl && <img src={user.bannerUrl} alt="" />}</div>
          <div className="profile-body"><Avatar user={user} size={64} presence={draft.status === 'INVISIBLE' ? 'OFFLINE' : draft.status} /><h2>{draft.displayName.trim() || displayName({ ...user, displayName: null })}</h2><small>@{user.username}</small>{draft.customStatus && <p>{draft.customStatus}</p>}{draft.bio && <p className="whitespace-pre-wrap break-words">{draft.bio}</p>}</div>
        </div>
      </section>
      {error && <FieldError>{error}</FieldError>}
      {dirty && (
        <div className="save-bar" role="status"><Icon name="info" size={20} /><span>Tienes cambios sin guardar</span><button type="button" className="btn-secondary" disabled={busy} onClick={() => { setDraft(saved); setError(''); }}>Descartar</button><button className="btn-primary" disabled={busy}>Guardar</button></div>
      )}
    </form>
  );
}
