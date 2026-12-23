import { CreateServerInput, type InvitePreview, type ServerSummary } from '@ezydc/shared';
import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { useNavigate } from 'react-router';
import { SpaceIcon } from '../../../components/Avatar';
import { Icon } from '../../../components/Icon';
import { Modal } from '../../../components/Modal';
import { api } from '../../../lib/api';
import { plural } from '../../../lib/format';
import { queryClient, qk } from '../../../lib/queryClient';
import { errorText, toast } from '../../../stores/ui';

export const FieldError = ({ children }: { children: string }) => <p className="field-error" role="alert"><Icon name="error" size={16} />{children}</p>;

export function CreateServerModal({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = CreateServerInput.safeParse({ name });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Nombre no válido');
    setBusy(true);
    try {
      const server = await api<ServerSummary>('/servers', { method: 'POST', body: parsed.data });
      await queryClient.invalidateQueries({ queryKey: qk.servers });
      onClose();
      toast(`${server.name} ya está lista`);
      navigate(`/channels/${server.id}`);
    } catch (err) { setError(errorText(err)); setBusy(false); }
  }
  return (
    <Modal title="Crear comunidad" onClose={onClose} footer={<><button type="button" className="btn-secondary" onClick={onClose}>Cancelar</button><button form="crear-comunidad" className="btn-primary" disabled={busy || !name.trim()}>Crear</button></>}>
      <form id="crear-comunidad" onSubmit={(e) => void onSubmit(e)}>
        <div className="mb-4 flex items-center gap-3"><SpaceIcon name={name.trim() || '?'} iconUrl={null} size={52} /><p className="hint">Usaremos sus iniciales como icono. Empezará con un canal de texto y una sala de voz.</p></div>
        <label className="field"><span>Nombre de la comunidad</span><input autoFocus className="input" value={name} maxLength={100} onChange={(e) => { setName(e.target.value); setError(''); }} placeholder="Ej. Diseño Editorial" /></label>
        {error && <FieldError>{error}</FieldError>}
      </form>
    </Modal>
  );
}

const inviteCode = (value: string) => value.trim().replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop() ?? '';

export function JoinServerModal({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const code = inviteCode(value);
  const valid = /^[A-Za-z0-9]{4,16}$/.test(code);
  const preview = useQuery({ queryKey: ['invite', code], queryFn: () => api<InvitePreview>(`/invites/${code}`), enabled: valid && code.length >= 8, retry: false });

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!valid) return setError('Ese código de invitación no es válido');
    setBusy(true);
    try {
      const server = await api<ServerSummary>(`/invites/${code}`, { method: 'POST' });
      await queryClient.invalidateQueries({ queryKey: qk.servers });
      onClose();
      navigate(`/channels/${server.id}`);
    } catch (err) { setError(errorText(err)); setBusy(false); }
  }
  return (
    <Modal title="Unirme con invitación" onClose={onClose} footer={<><button type="button" className="btn-secondary" onClick={onClose}>Cancelar</button><button form="unirme" className="btn-primary" disabled={busy || !value.trim()}>Unirme</button></>}>
      <form id="unirme" onSubmit={(e) => void onSubmit(e)}>
        <p className="hint mb-3">Pega el enlace o el código que te han compartido.</p>
        <label className="field"><span>Enlace o código</span><input autoFocus className="input" value={value} onChange={(e) => { setValue(e.target.value); setError(''); }} placeholder={`${window.location.host}/invite/AbCd1234`} autoCapitalize="none" autoComplete="off" /></label>
        {preview.data && <div className="card card-inset mt-3 flex items-center gap-3"><SpaceIcon name={preview.data.server.name} iconUrl={preview.data.server.iconUrl} /><span><strong className="block">{preview.data.server.name}</strong><small>{plural(preview.data.server.memberCount, 'miembro', 'miembros')}</small></span></div>}
        {error && <FieldError>{error}</FieldError>}
      </form>
    </Modal>
  );
}
