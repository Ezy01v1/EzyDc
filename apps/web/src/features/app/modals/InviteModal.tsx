import type { ChannelDto, DmChannelDto, InviteDto, MemberDto, Page, RelationshipDto, UserPublic } from '@ezydc/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Avatar } from '../../../components/Avatar';
import { Modal } from '../../../components/Modal';
import { api } from '../../../lib/api';
import { displayName } from '../../../lib/format';
import { qk } from '../../../lib/queryClient';
import { errorText, toast } from '../../../stores/ui';
import { FieldError } from './AddServerModal';

export function InviteModal({ serverId, serverName, channels, canInvite = true, room, onClose }: {
  serverId: string; serverName: string; channels: ChannelDto[]; canInvite?: boolean;
  /** Desde una llamada: también se puede avisar a amigos que ya son miembros. */
  room?: { id: string; name: string; inside: Set<string> };
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const [sent, setSent] = useState<string[]>([]);
  const [channelId, setChannel] = useState("");
  const invite = useQuery({
    queryKey: ['invite-create', serverId, channelId],
    queryFn: () => api<InviteDto>(`/servers/${serverId}/invites`, { method: 'POST', body: { maxAgeSeconds: 7 * 86400, ...(channelId ? { channelId } : {}) } }),
    enabled: canInvite,
    staleTime: Infinity,
    gcTime: 0,
  });
  const { data: relations = [] } = useQuery({ queryKey: qk.relationships, queryFn: () => api<RelationshipDto[]>('/users/me/relationships') });
  const { data: members } = useQuery({ queryKey: qk.members(serverId), queryFn: () => api<Page<MemberDto>>(`/servers/${serverId}/members?limit=1000`) });
  const url = invite.data ? `${window.location.origin}/invite/${invite.data.code}` : '';
  const memberIds = new Set(members?.items.map((m) => m.user.id));
  const all = members ? relations.filter((r) => r.type === 'FRIEND').map((r) => r.target) : [];
  const friends = canInvite ? all.filter((u) => !memberIds.has(u.id)) : [];
  const callable = room ? all.filter((u) => memberIds.has(u.id) && !room.inside.has(u.id)) : [];

  async function send(user: UserPublic, content = `Te invito a ${serverName}: ${url}`) {
    setSent((s) => [...s, user.id]);
    try {
      const dm = await api<DmChannelDto>('/users/me/channels', { method: 'POST', body: { recipientIds: [user.id] } });
      await api(`/channels/${dm.id}/messages`, { method: 'POST', body: { content } });
      toast(`Invitación enviada a ${displayName(user)}`, 'ok', { label: 'Ver chat', run: () => { onClose(); void navigate(`/channels/@me/${dm.id}`); } });
    } catch (e) {
      setSent((s) => s.filter((x) => x !== user.id));
      toast(errorText(e), 'error');
    }
  }
  return (
    <Modal title="Invitar personas" onClose={onClose} footer={<button className="btn-primary" onClick={onClose}>Listo</button>}>
      {room && callable.length > 0 && (
        <>
          <h3 className="mb-2">Avisar para entrar en {room.name}</h3>
          <ul className="scroll-list mb-5">{callable.map((u) => <li key={u.id} className="person-row"><Avatar user={u} size={32} /><span className="min-w-0 flex-1 truncate">{displayName(u)}</span><button className="btn-secondary btn-sm" disabled={sent.includes(u.id)} onClick={() => void send(u, `Estoy en ${room.name}, en ${serverName}. Entra: ${window.location.origin}/channels/${serverId}/${room.id}`)}>{sent.includes(u.id) ? 'Avisado' : 'Avisar'}</button></li>)}</ul>
        </>
      )}
      {!canInvite && !callable.length && <p className="hint">No hay amigos de esta comunidad a los que avisar, y tu rol no permite crear invitaciones.</p>}
      {canInvite && <><label className="field"><span>Canal de llegada</span><select className="input" value={channelId} onChange={(e) => { setChannel(e.target.value); setSent([]); }}>
        <option value="">Portada de la comunidad</option>
        {channels.filter((c) => c.type === 'TEXT' || c.type === 'ANNOUNCEMENT').map((ch) => <option key={ch.id} value={ch.id}>#{ch.name}</option>)}
      </select></label>
      <label className="field"><span>Enlace de invitación</span>
        <span className="flex gap-2"><input readOnly className="input" value={invite.isPending ? 'Generando…' : url} onFocus={(e) => e.target.select()} />
          <button type="button" className="btn-secondary" disabled={!url} onClick={() => void navigator.clipboard.writeText(url).then(() => toast('Enlace copiado'), () => toast('No se pudo copiar. Selecciónalo y cópialo a mano.', 'error'))}>Copiar</button></span>
      </label>
      <p className="hint mt-2">Caduca en 7 días.</p></>}
      {invite.isError && <FieldError>{invite.error.message}</FieldError>}
      {friends.length > 0 && (
        <>
          <h3 className="mt-5 mb-2">Tus amigos</h3>
          <ul className="scroll-list">{friends.map((u) => <li key={u.id} className="person-row"><Avatar user={u} size={32} /><span className="min-w-0 flex-1 truncate">{displayName(u)}</span><button className="btn-secondary btn-sm" disabled={!url || sent.includes(u.id)} onClick={() => void send(u)}>{sent.includes(u.id) ? 'Enviada' : 'Invitar'}</button></li>)}</ul>
        </>
      )}
    </Modal>
  );
}
