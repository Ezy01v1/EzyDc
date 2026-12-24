import type { ServerDetail } from '@ezydc/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../../lib/api';
import { qk } from '../../../lib/queryClient';
import { errorText, toast } from '../../../stores/ui';
import { SettingsHeader } from './SettingsShell';

export function ServerGeneralTab({ server }: { server: ServerDetail }) {
  const qc = useQueryClient();
  const [name, setName] = useState(server.name);
  const [description, setDescription] = useState(server.description ?? '');
  const [busy, setBusy] = useState(false);
  const dirty = name.trim() !== server.name || description.trim() !== (server.description ?? '');
  async function save() {
    setBusy(true);
    try {
      await api(`/servers/${server.id}`, { method: 'PATCH', body: { name, description: description.trim() || null } });
      await Promise.all([qc.invalidateQueries({ queryKey: qk.server(server.id) }), qc.invalidateQueries({ queryKey: qk.servers })]);
      toast('Comunidad guardada');
    } catch (e) { toast(errorText(e), 'error'); } finally { setBusy(false); }
  }
  return (
    <>
      <SettingsHeader title="General">Cómo se presenta la comunidad en su portada.</SettingsHeader>
      <form className="card settings-card" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <label className="field"><span>Nombre</span><input className="input" value={name} required minLength={2} maxLength={100} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field"><span>Descripción</span><textarea className="input resize-none" rows={3} maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="De qué va esta comunidad" /><small>{description.length}/300</small></label>
        <button className="btn-primary justify-self-end" disabled={busy || !dirty || name.trim().length < 2}>Guardar</button>
      </form>
    </>
  );
}
