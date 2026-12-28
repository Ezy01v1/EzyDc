import { type AuditLogDto, type BanDto, hasPermission, type MemberDto, type MessageReportDto, type Page, Permission, type ServerDetail, type WordFilterDto } from '@ezydc/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { type FormEvent, useState } from 'react';
import { Avatar } from '../../../components/Avatar';
import { Icon } from '../../../components/Icon';
import { Menu, MenuItem } from '../../../components/Menu';
import { api } from '../../../lib/api';
import { displayName, relativeTime } from '../../../lib/format';
import { messageLink } from '../../../lib/messageLink';
import { qk } from '../../../lib/queryClient';
import { myTopPosition } from '../../../lib/roles';
import { useAuth } from '../../../stores/auth';
import { confirmAction, errorText, toast } from '../../../stores/ui';
import { SettingsHeader } from './SettingsShell';

const TIMEOUTS = [{ label: '10 minutos', s: 600 }, { label: '1 hora', s: 3600 }, { label: '1 día', s: 86400 }, { label: '1 semana', s: 7 * 86400 }];
const ACTIONS: Record<string, string> = {
  MEMBER_KICK: 'expulsó a', MEMBER_BAN: 'baneó a', MEMBER_UNBAN: 'quitó el baneo a', MEMBER_TIMEOUT: 'aisló a', MEMBER_TIMEOUT_END: 'quitó el aislamiento a',
  REPORT_RESOLVED: 'resolvió un reporte',
  WORD_ADD: 'bloqueó la palabra', WORD_REMOVE: 'desbloqueó la palabra', SERVER_UPDATE: 'cambió los datos de la comunidad',
};

export function ModerationTab({ server }: { server: ServerDetail }) {
  const qc = useQueryClient();
  const me = useAuth((s) => s.user?.id);
  const perms = BigInt(server.myPermissions);
  const can = (p: bigint) => hasPermission(perms, p);
  const [filter, setFilter] = useState('');
  const top = myTopPosition(server, me);
  const base = `/servers/${server.id}`;
  const { data: members } = useQuery({ queryKey: qk.members(server.id), queryFn: () => api<Page<MemberDto>>(`${base}/members?limit=1000`) });
  const bans = useQuery({ queryKey: ['bans', server.id], queryFn: () => api<BanDto[]>(`${base}/bans`), enabled: can(Permission.BAN_MEMBERS) });
  const words = useQuery({ queryKey: ['words', server.id], queryFn: () => api<WordFilterDto[]>(`${base}/word-filters`), enabled: can(Permission.MANAGE_SERVER) });
  const audit = useQuery({ queryKey: ['audit', server.id], queryFn: () => api<AuditLogDto[]>(`${base}/audit-log`), enabled: can(Permission.VIEW_AUDIT_LOG) });

  const reports = useQuery({
    queryKey: ['reports', server.id],
    queryFn: () => api<MessageReportDto[]>(`${base}/message-reports`),
    refetchInterval: 30_000,
  });

  async function run(path: string, method: 'POST' | 'PUT' | 'DELETE', body: unknown, done: string) {
    try {
      await api(base + path, { method, ...(body === undefined ? {} : { body }) });
      toast(done);
      await Promise.all([qk.members(server.id), ['bans', server.id], ['words', server.id], ['audit', server.id], ['reports', server.id]].map((queryKey) => qc.invalidateQueries({ queryKey })));
    } catch (e) { toast(errorText(e), 'error'); }
  }
  async function remove(m: MemberDto, ban: boolean) {
    const name = displayName(m.user);
    const ok = await confirmAction({ title: `${ban ? 'Banear' : 'Expulsar'} a ${name}`, body: ban ? 'Saldrá de la comunidad y no podrá volver con ninguna invitación hasta que le quites el baneo.' : 'Saldrá de la comunidad. Podrá volver con una invitación.', action: ban ? 'Banear' : 'Expulsar' });
    if (!ok) return;
    await (ban ? run(`/bans/${m.user.id}`, 'PUT', {}, `Has baneado a ${name}`) : run(`/members/${m.user.id}/kick`, 'POST', {}, `Has expulsado a ${name}`));
  }
  const position = (m: MemberDto) => Math.max(0, ...server.roles.filter((r) => m.roleIds.includes(r.id)).map((r) => r.position));
  const shown = (members?.items ?? []).filter((m) => m.user.id !== me && m.user.id !== server.ownerId && position(m) < top && `${m.user.username} ${m.user.displayName ?? ''}`.toLowerCase().includes(filter.toLowerCase()));

  function addWord(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const pattern = String(new FormData(form).get('pattern') ?? '').trim();
    if (pattern) void run('/word-filters', 'POST', { pattern }, 'Palabra bloqueada').then(() => form.reset());
  }

  return (
    <div className="grid gap-5">
      <SettingsHeader title="Moderación">Solo puedes moderar a personas con un rol por debajo del tuyo.</SettingsHeader>
      {(can(Permission.KICK_MEMBERS) || can(Permission.BAN_MEMBERS) || can(Permission.MODERATE_MEMBERS)) && (
        <section className="card settings-card">
          <h2>Personas</h2>
          <label className="search-field"><Icon name="search" size={18} /><input type="search" aria-label="Buscar persona" placeholder="Buscar por nombre…" value={filter} onChange={(e) => setFilter(e.target.value)} /></label>
          {!shown.length && <p className="hint">No hay nadie a quien puedas moderar.</p>}
          <ul className="person-list">
            {shown.map((m) => (
              <li key={m.user.id} className="person-row">
                <Avatar user={m.user} size={36} />
                <span className="min-w-0 flex-1 truncate">{displayName(m.user)} <small>@{m.user.username}</small></span>
                {m.timeoutUntil && <span className="tag">En silencio hasta {new Date(m.timeoutUntil).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' })}</span>}
                <Menu label={`Moderar a ${displayName(m.user)}`}>
                  {can(Permission.MODERATE_MEMBERS) && <p className="menu-label">Aislar: puede leer, no escribir ni hablar</p>}
                  {can(Permission.MODERATE_MEMBERS) && TIMEOUTS.map((t) => <MenuItem key={t.s} icon="schedule" onClick={() => void run(`/members/${m.user.id}/timeout`, 'PUT', { seconds: t.s }, `${displayName(m.user)}: aislamiento de ${t.label}`)}>{t.label}</MenuItem>)}
                  {can(Permission.MODERATE_MEMBERS) && m.timeoutUntil && <MenuItem icon="check" onClick={() => void run(`/members/${m.user.id}/timeout`, 'PUT', { seconds: 0 }, 'Aislamiento retirado')}>Quitar aislamiento</MenuItem>}
                  {can(Permission.KICK_MEMBERS) && <MenuItem icon="logout" danger onClick={() => void remove(m, false)}>Expulsar</MenuItem>}
                  {can(Permission.BAN_MEMBERS) && <MenuItem icon="block" danger onClick={() => void remove(m, true)}>Banear</MenuItem>}
                </Menu>
              </li>
            ))}
          </ul>
        </section>
      )}
      {can(Permission.BAN_MEMBERS) && (
        <section className="card settings-card">
          <h2>Baneados</h2>
          {!bans.data?.length && <p className="hint">Nadie está baneado.</p>}
          <ul className="person-list">{bans.data?.map((b) => <li key={b.user.id} className="person-row"><Avatar user={b.user} size={32} /><span className="min-w-0 flex-1 truncate">{displayName(b.user)}</span><button className="btn-secondary btn-sm" onClick={() => void run(`/bans/${b.user.id}`, 'DELETE', undefined, 'Baneo retirado')}>Quitar baneo</button></li>)}</ul>
        </section>
      )}
      {can(Permission.MANAGE_SERVER) && (
        <section className="card settings-card">
          <h2>Palabras bloqueadas</h2>
          <p className="hint">No se podrá enviar un mensaje que las contenga. Da igual si llevan tildes o mayúsculas.</p>
          <form className="flex gap-2" onSubmit={addWord}><input className="input" name="pattern" minLength={2} maxLength={100} required placeholder="Palabra o frase" aria-label="Palabra o frase" /><button className="btn-primary">Bloquear</button></form>
          <div className="flex flex-wrap gap-2">{words.data?.map((w) => <span key={w.id} className="tag">{w.pattern}<button aria-label={`Desbloquear ${w.pattern}`} onClick={() => void run(`/word-filters/${w.id}`, 'DELETE', undefined, 'Palabra desbloqueada')}><Icon name="close" size={14} /></button></span>)}</div>
        </section>
      )}
      <section className="card settings-card">
        <h2>Reportes pendientes</h2>
        {reports.isPending && <p className="hint">Cargando reportes…</p>}
        {reports.isError && <p className="field-error" role="alert">{errorText(reports.error)}</p>}
        {reports.data?.length === 0 && <p className="hint">No hay reportes de los canales que puedes moderar.</p>}
        <ul className="rows">{reports.data?.map((report) => <li key={report.id} className="person-row">
          <div className="min-w-0 flex-1">
            <strong className="break-words">{report.reason}</strong>
            <p className="hint break-words">{report.excerpt || 'Mensaje con adjunto'}</p>
            {report.messageId && <Link className="text-accent" to={messageLink(server.id, report.channelId, report.messageId, report.parentId)}>Abrir mensaje</Link>}
          </div>
          <button className="btn-secondary btn-sm" onClick={() => void run(`/message-reports/${report.id}/resolve`, 'PUT', undefined, 'Reporte resuelto')}>Resolver</button>
        </li>)}</ul>
      </section>
      {can(Permission.VIEW_AUDIT_LOG) && (
        <section className="card settings-card">
          <h2>Registro</h2>
          {!audit.data?.length && <p className="hint">Todavía no hay acciones de moderación.</p>}
          <ul className="grid gap-2">{audit.data?.map((a) => <li key={a.id} className="flex justify-between gap-3 text-sm"><span><strong>{a.actor ? displayName(a.actor) : 'Alguien'}</strong> {ACTIONS[a.action] ?? a.action} {a.target ? displayName(a.target) : a.action.startsWith('WORD') ? `«${a.detail}»` : ''}</span><small>{relativeTime(a.createdAt)}</small></li>)}</ul>
        </section>
      )}
    </div>
  );
}
