import { type MemberDto, type Page, type ServerDetail } from '@ezydc/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Avatar } from '../../../components/Avatar';
import { api } from '../../../lib/api';
import { displayName } from '../../../lib/format';
import { qk } from '../../../lib/queryClient';
import { byPositionDesc, hex, myTopPosition } from '../../../lib/roles';
import { Icon } from '../../../components/Icon';
import { Menu, MenuItem } from '../../../components/Menu';
import { plural } from '../../../lib/format';
import { FieldError } from '../modals/AddServerModal';
import { SettingsHeader } from './SettingsShell';
import { useAuth } from '../../../stores/auth';

export function MembersTab({ server }: { server: ServerDetail }) {
  const qc = useQueryClient();
  const me = useAuth((s) => s.user?.id);
  const [filter, setFilter] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { data } = useQuery({
    queryKey: qk.members(server.id),
    queryFn: () => api<Page<MemberDto>>(`/servers/${server.id}/members?limit=1000`),
  });

  const top = myTopPosition(server, me);
  const roles = useMemo(() => server.roles.filter((r) => r.id !== server.id).sort(byPositionDesc), [server]);
  const assignable = roles.filter((r) => r.position < top);
  const members = (data?.items ?? []).filter((m) =>
    `${m.user.username} ${m.user.displayName ?? ''} ${m.nickname ?? ''}`.toLowerCase().includes(filter.toLowerCase()),
  );

  async function setRole(m: MemberDto, roleId: string, add: boolean) {
    setError(null);
    // Optimista; el evento MEMBER_UPDATE confirma (o el error revierte).
    const roleIds = add ? [...m.roleIds, roleId] : m.roleIds.filter((r) => r !== roleId);
    qc.setQueryData<Page<MemberDto>>(qk.members(server.id), (d) =>
      d ? { ...d, items: d.items.map((x) => (x.user.id === m.user.id ? { ...x, roleIds } : x)) } : d,
    );
    try {
      await api(`/servers/${server.id}/members/${m.user.id}/roles/${roleId}`, { method: add ? 'PUT' : 'DELETE' });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
      void qc.invalidateQueries({ queryKey: qk.members(server.id) });
    }
  }

  return (
    <div>
      <SettingsHeader title="Miembros">{plural(data?.items.length ?? 0, 'miembro', 'miembros')}. Solo puedes asignar roles por debajo del tuyo.</SettingsHeader>
      <label className="search-field mb-4"><Icon name="search" size={18} /><input type="search" aria-label="Buscar miembro" placeholder="Buscar por nombre…" value={filter} onChange={(e) => setFilter(e.target.value)} /></label>
      {error && <FieldError>{error}</FieldError>}

      <ul className="card person-list">
        {members.map((m) => {
          const missing = assignable.filter((r) => !m.roleIds.includes(r.id));
          return (
            <li key={m.user.id} className="person-row person-wrap">
              <Avatar user={m.user} size={36} />
              <div className="min-w-32 flex-1">
                <div className="truncate text-sm font-semibold">
                  {m.nickname ?? displayName(m.user)}
                  {server.ownerId === m.user.id && <span className="tag ml-2">Creó la comunidad</span>}
                </div>
                <div className="truncate text-xs text-fg-subtle">@{m.user.username}</div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {roles
                  .filter((r) => m.roleIds.includes(r.id))
                  .map((r) => (
                    <span key={r.id} className="tag">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: r.color ? hex(r.color) : 'var(--fg-subtle)' }} />
                      {r.name}
                      {r.position < top && (
                        <button aria-label={`Quitar ${r.name}`} className="ml-0.5 hover:text-danger" onClick={() => void setRole(m, r.id, false)}>
                          <Icon name="close" size={14} />
                        </button>
                      )}
                    </span>
                  ))}
                {missing.length > 0 && (
                  <Menu label={`Añadir rol a ${displayName(m.user)}`} trigger={<span className="text-button"><Icon name="add" size={16} />Añadir rol</span>}>
                    {missing.map((r) => <MenuItem key={r.id} onClick={() => void setRole(m, r.id, true)}>{r.name}</MenuItem>)}
                  </Menu>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
