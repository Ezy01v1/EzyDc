import {
  type ChannelDto,
  hasPermission,
  type MemberDto,
  type OverwriteDto,
  type Page,
  Permission,
  PERMISSION_GROUPS,
  type ServerDetail,
} from '@ezydc/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { api } from '../../../lib/api';
import { displayName } from '../../../lib/format';
import { qk } from '../../../lib/queryClient';
import { byPositionDesc, hex } from '../../../lib/roles';
import { useAuth } from '../../../stores/auth';
import { Icon, type IconName } from '../../../components/Icon';
import { confirmAction, errorText, toast } from '../../../stores/ui';
import { FieldError } from '../modals/AddServerModal';
import { SettingsHeader, SettingsShell, type Tab } from './SettingsShell';

type TabId = 'general' | 'permissions';

export default function ChannelSettings({
  server,
  channel,
  onClose,
}: {
  server: ServerDetail;
  channel: ChannelDto;
  onClose: () => void;
}) {
  const perms = BigInt(server.channelPermissions[channel.id] ?? '0');
  const canManageChannel = hasPermission(perms, Permission.MANAGE_CHANNELS);
  const canManageRoles = hasPermission(perms, Permission.MANAGE_ROLES);
  const tabs: Tab<TabId>[] = [
    ...(canManageChannel ? [{ id: 'general' as const, label: 'General', icon: 'tune' as const, hint: 'Nombre, tema y categoría' }] : []),
    ...(canManageRoles ? [{ id: 'permissions' as const, label: 'Permisos', icon: 'shield' as const, hint: 'Quién puede ver y escribir' }] : []),
  ];
  const [tab, setTab] = useState<TabId | null>(null);
  const active = tab ?? tabs[0]?.id;

  return (
    <SettingsShell title="Ajustes de canal" heading={`${channel.type === 'VOICE' ? '' : '#'}${channel.name ?? ''}`} tabs={tabs} active={tab} onTab={setTab} onClose={onClose}>
      {active === 'general' ? (
        <GeneralTab server={server} channel={channel} onClose={onClose} />
      ) : (
        <PermissionsTab server={server} channel={channel} />
      )}
    </SettingsShell>
  );
}

const SLOWMODE: [number, string][] = [[0, 'Desactivado'], [5, '5 segundos'], [10, '10 segundos'], [30, '30 segundos'], [60, '1 minuto'], [300, '5 minutos'], [3600, '1 hora']];

function GeneralTab({ server, channel, onClose }: { server: ServerDetail; channel: ChannelDto; onClose: () => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [name, setName] = useState(channel.name ?? '');
  const [topic, setTopic] = useState(channel.topic ?? '');
  const [parent, setParent] = useState(channel.parentId);
  const [slow, setSlow] = useState(channel.slowmodeSeconds);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const categories = server.channels.filter((c) => c.type === 'CATEGORY').sort((a, b) => a.position - b.position);
  const dirty = name !== (channel.name ?? '') || topic !== (channel.topic ?? '') || parent !== channel.parentId || slow !== channel.slowmodeSeconds;
  const isText = channel.type === 'TEXT' || channel.type === 'ANNOUNCEMENT';

  async function save() {
    setBusy(true);
    setError('');
    try {
      await api(`/channels/${channel.id}`, { method: 'PATCH', body: { name, ...(isText ? { topic: topic || null, slowmodeSeconds: slow } : {}) } });
      if (parent !== channel.parentId) {
        const position = server.channels.filter((c) => c.parentId === parent && c.type !== 'CATEGORY').length;
        await api(`/servers/${server.id}/channels/positions`, { method: 'PATCH', body: [{ id: channel.id, position, parentId: parent }] });
      }
      await qc.invalidateQueries({ queryKey: qk.server(server.id) });
      toast('Canal guardado');
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }

  async function remove() {
    if (!(await confirmAction({ title: 'Eliminar canal', body: `Se eliminará «${channel.name}» y todo su historial. No se puede deshacer.`, action: 'Eliminar' }))) return;
    try {
      await api(`/channels/${channel.id}`, { method: 'DELETE' });
      onClose();
      navigate(`/channels/${server.id}`, { replace: true });
      await qc.invalidateQueries({ queryKey: qk.server(server.id) });
      toast('Canal eliminado');
    } catch (e) { setError(errorText(e)); }
  }

  return (
    <>
      <SettingsHeader title="General">Cómo se presenta el canal.</SettingsHeader>
      <form className="card settings-card" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <label className="field"><span>Nombre del canal</span><input className="input" value={name} required maxLength={100} onChange={(e) => setName(e.target.value)} /></label>
        {isText && <label className="field"><span>Tema del canal</span><textarea className="input resize-none" rows={3} maxLength={1024} value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="De qué se habla aquí" /></label>}
        {isText && <label className="field"><span>Modo lento</span><select className="input" value={slow} onChange={(e) => setSlow(Number(e.target.value))}>{SLOWMODE.map(([s, label]) => <option key={s} value={s}>{label}</option>)}{!SLOWMODE.some(([s]) => s === slow) && <option value={slow}>{slow} segundos</option>}</select><small>Tiempo que cada persona espera entre mensajes. Quien modera no espera.</small></label>}
        {categories.length > 0 && <label className="field"><span>Categoría</span><select className="input" value={parent ?? ''} onChange={(e) => setParent(e.target.value || null)}><option value="">Sin categoría</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
        {error && <FieldError>{error}</FieldError>}
        <div className="flex flex-wrap justify-between gap-3">
          <button type="button" className="btn-outline-danger" onClick={() => void remove()}><Icon name="delete" size={18} />Eliminar canal</button>
          <button className="btn-primary" disabled={busy || !dirty || !name.trim()}>Guardar</button>
        </div>
      </form>
    </>
  );
}

type Tri = 'allow' | 'inherit' | 'deny';

function PermissionsTab({ server, channel }: { server: ServerDetail; channel: ChannelDto }) {
  const qc = useQueryClient();
  const me = useAuth((s) => s.user?.id);
  const [selected, setSelected] = useState<string>(server.id);
  const [error, setError] = useState<string | null>(null);
  const key = ['overwrites', channel.id];
  const { data: overwrites = [] } = useQuery({
    queryKey: key,
    queryFn: () => api<OverwriteDto[]>(`/channels/${channel.id}/overwrites`),
  });
  const { data: members } = useQuery({
    queryKey: qk.members(server.id),
    queryFn: () => api<Page<MemberDto>>(`/servers/${server.id}/members?limit=1000`),
  });

  const roles = useMemo(() => [...server.roles].sort(byPositionDesc), [server.roles]);
  const memberName = (id: string) => {
    const m = members?.items.find((x) => x.user.id === id);
    return m ? (m.nickname ?? displayName(m.user)) : 'Miembro';
  };
  // @everyone siempre aparece, aunque no tenga override.
  const targets: { id: string; type: 'ROLE' | 'MEMBER' }[] = [
    { id: server.id, type: 'ROLE' },
    ...overwrites.filter((o) => o.targetId !== server.id).map((o) => ({ id: o.targetId, type: o.type })),
  ];
  const addable = [
    ...roles.filter((r) => !targets.some((t) => t.id === r.id)).map((r) => ({ id: r.id, type: 'ROLE' as const, label: `Rol: ${r.name}` })),
    ...(members?.items ?? [])
      .filter((m) => !targets.some((t) => t.id === m.user.id))
      .map((m) => ({ id: m.user.id, type: 'MEMBER' as const, label: `Miembro: ${m.nickname ?? displayName(m.user)}` })),
  ];
  const current = targets.find((t) => t.id === selected) ?? targets[0]!;
  const ow = overwrites.find((o) => o.targetId === current.id);
  const allow = BigInt(ow?.allow ?? '0');
  const deny = BigInt(ow?.deny ?? '0');
  const myPerms = BigInt(server.channelPermissions[channel.id] ?? '0');
  const isOwner = server.ownerId === me;

  async function write(next: { allow: bigint; deny: bigint }, type: 'ROLE' | 'MEMBER', targetId: string) {
    setError(null);
    const body = { type, allow: next.allow.toString(), deny: next.deny.toString() };
    qc.setQueryData<OverwriteDto[]>(key, (d = []) => [...d.filter((o) => o.targetId !== targetId), { targetId, ...body }]);
    try {
      await api(`/channels/${channel.id}/overwrites/${targetId}`, { method: 'PUT', body });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    }
    void qc.invalidateQueries({ queryKey: key });
  }

  function setTri(bit: bigint, v: Tri) {
    const next = {
      allow: v === 'allow' ? allow | bit : allow & ~bit,
      deny: v === 'deny' ? deny | bit : deny & ~bit,
    };
    void write(next, current.type, current.id);
  }

  async function removeTarget(id: string) {
    setError(null);
    try {
      await api(`/channels/${channel.id}/overwrites/${id}`, { method: 'DELETE' });
      setSelected(server.id);
      await qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    }
  }

  const label = (t: { id: string; type: 'ROLE' | 'MEMBER' }) =>
    t.type === 'ROLE' ? (roles.find((r) => r.id === t.id)?.name ?? 'Rol') : memberName(t.id);
  const roleColor = (id: string) => {
    const c = roles.find((r) => r.id === id)?.color;
    return c ? hex(c) : 'var(--fg-subtle)';
  };

  return (
    <div>
      <SettingsHeader
        title="Permisos"
        action={channel.parentId && (
          <button className="btn-secondary" onClick={() => {
            setError(null);
            void api(`/channels/${channel.id}/sync-permissions`, { method: 'POST' })
              .then(async () => { await qc.invalidateQueries({ queryKey: key }); await qc.invalidateQueries({ queryKey: qk.server(server.id) }); toast('Permisos copiados de la categoría'); })
              .catch((e) => setError(errorText(e)));
          }}><Icon name="content_copy" size={18} />Copiar permisos de la categoría</button>
        )}
      >Para hacerlo privado, deniega «Ver canal» a @everyone y permítelo a un rol.</SettingsHeader>
      {error && <FieldError>{error}</FieldError>}

      <div className="split-settings">
        <div className="card">
          <h2 className="mb-3">Roles y miembros</h2>
          <ul className="mb-3 flex flex-col gap-0.5">
            {targets.map((t) => (
              <li key={t.id} className="flex items-center">
                <button
                  onClick={() => setSelected(t.id)}
                  className="nav-item"
                  aria-current={current.id === t.id ? 'true' : undefined}
                >
                  {t.type === 'ROLE' ? (
                    <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: roleColor(t.id) }} />
                  ) : (
                    <Icon name="person" size={18} />
                  )}
                  <span className="truncate">{label(t)}</span>
                </button>
                {t.id !== server.id && (
                  <button aria-label={`Quitar ajuste de ${label(t)}`} className="icon-button" onClick={() => void removeTarget(t.id)}>
                    <Icon name="close" size={16} />
                  </button>
                )}
              </li>
            ))}
          </ul>
          {addable.length > 0 && (
            <select
              aria-label="Añadir rol o miembro"
              className="input"
              value=""
              onChange={(e) => {
                const t = addable.find((a) => a.id === e.target.value);
                if (!t) return;
                setSelected(t.id);
                void write({ allow: 0n, deny: 0n }, t.type, t.id);
              }}
            >
              <option value="">Añadir rol o miembro…</option>
              {addable.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          )}
        </div>

        <section className="card min-w-0">
          <h2 className="mb-4">Permisos de {label(current)}</h2>
          {PERMISSION_GROUPS.filter((g) => g.channel || g.title === 'General').map((g) => (
            <div key={g.title} className="mb-6">
              <h3 className="mb-1">{g.title}</h3>
              <div className="divide-y divide-surface-3">
                {g.items
                  .filter((it) => g.channel || it.key === 'MANAGE_CHANNELS' || it.key === 'MANAGE_ROLES' || it.key === 'CREATE_INVITE')
                  .map((it) => {
                    const bit = Permission[it.key];
                    const value: Tri = (allow & bit) === bit ? 'allow' : (deny & bit) === bit ? 'deny' : 'inherit';
                    const locked = !isOwner && !hasPermission(myPerms, bit);
                    return (
                      <div key={it.key} className="permission-row">
                        <div className="min-w-0">
                          <div className="text-sm font-medium">{it.label}</div>
                          <div className="text-xs text-fg-subtle">{it.description}</div>
                        </div>
                        <TriState label={it.label} value={value} onChange={(v) => setTri(bit, v)} disabled={locked} />
                      </div>
                    );
                  })}
              </div>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}

const TRI: { v: Tri; label: string; icon: IconName | null }[] = [
  { v: 'deny', label: 'Denegar', icon: 'close' },
  { v: 'inherit', label: 'Heredar', icon: null },
  { v: 'allow', label: 'Permitir', icon: 'check' },
];

function TriState({ label, value, onChange, disabled }: { label: string; value: Tri; onChange: (v: Tri) => void; disabled: boolean }) {
  return (
    <div className="tri-state" role="radiogroup" aria-label={label}>
      {TRI.map((o) => <button key={o.v} role="radio" aria-checked={value === o.v} data-value={o.v} disabled={disabled} onClick={() => onChange(o.v)}>{o.icon ? <Icon name={o.icon} size={16} /> : <span aria-hidden="true">–</span>}{o.label}</button>)}
    </div>
  );
}
