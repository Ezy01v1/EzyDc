import { hasPermission, Permission, type ServerDetail, type ServerListItem } from '@ezydc/shared';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { SpaceIcon } from '../../../components/Avatar';
import { Icon } from '../../../components/Icon';
import { api } from '../../../lib/api';
import type { AppLink } from '../../../lib/appLink';
import { plural } from '../../../lib/format';
import { qk } from '../../../lib/queryClient';
import { useCallStore } from '../../../stores/call';
import { errorText, toast } from '../../../stores/ui';
import { useInvite, useJoinInvite } from '../../invite/useJoinInvite';
import { useOccupants } from '../community/useOccupants';

const MAX_CARDS = 3;

/** Invitaciones, canales y salas enlazados en un mensaje, con su botón. */
export function AppLinkCards({ links }: { links: AppLink[] }) {
  const cards = links.filter((l) => l.kind === 'invite' || (l.serverId !== '@me' && l.channelId)).slice(0, MAX_CARDS);
  if (!cards.length) return null;
  return <div className="mt-1 grid gap-1.5">{cards.map((l) => (l.kind === 'invite' ? <InviteCard key={l.path} code={l.code} /> : <ChannelCard key={l.path} link={l} />))}</div>;
}

function Card({ icon, title, detail, children }: { icon: ReactNode; title: string; detail: string; children?: ReactNode }) {
  return <article className="app-link-card">{icon}<div className="min-w-0 flex-1"><strong className="block truncate">{title}</strong><small className="block truncate">{detail}</small></div>{children}</article>;
}

function InviteCard({ code }: { code: string }) {
  const { preview, gone } = useInvite(code);
  const join = useJoinInvite(code);
  const { data: servers } = useQuery({ queryKey: qk.servers, queryFn: () => api<ServerListItem[]>('/servers') });
  if (preview.isPending) return <Card icon={<span className="skeleton h-10 w-10" />} title="Invitación" detail="Cargando…" />;
  if (!preview.data) return <Card icon={<span className="glyph"><Icon name="error" size={20} /></span>} title={gone ? 'Invitación caducada' : 'No se pudo cargar la invitación'} detail={gone ? 'Pide un enlace nuevo.' : 'Comprueba tu conexión.'} />;
  const { server } = preview.data;
  const member = servers?.some((s) => s.id === server.id);
  return (
    <Card icon={<SpaceIcon name={server.name} iconUrl={server.iconUrl} size={40} />} title={server.name} detail={member ? 'Ya eres miembro' : `Invitación · ${plural(server.memberCount, 'miembro', 'miembros')}`}>
      {member ? <Link className="btn-secondary btn-sm" to={`/channels/${server.id}`}>Abrir</Link>
        : <button type="button" className="btn-primary btn-sm" disabled={join.isPending} onClick={() => join.mutate(undefined, { onError: (e) => toast(errorText(e), 'error') })}>{join.isPending ? 'Uniéndote…' : 'Unirme'}</button>}
    </Card>
  );
}

function ChannelCard({ link }: { link: Extract<AppLink, { kind: 'channel' }> }) {
  const { data: server, isPending } = useQuery({ queryKey: qk.server(link.serverId), queryFn: () => api<ServerDetail>(`/servers/${link.serverId}`), retry: false });
  if (isPending) return <Card icon={<span className="skeleton h-10 w-10" />} title="Canal" detail="Cargando…" />;
  const channel = server?.channels.find((c) => c.id === link.channelId);
  if (!server || !channel) return <Card icon={<span className="glyph"><Icon name="lock" size={20} /></span>} title="Canal no disponible" detail="No tienes acceso o ya no existe." />;
  if (channel.type === 'VOICE' && !link.path.includes('?')) return <RoomCard server={server} channelId={channel.id} name={channel.name ?? 'Voz'} path={link.path} />;
  return <Card icon={<span className="glyph"><Icon name={channel.type === 'VOICE' ? 'headphones' : 'tag'} size={20} /></span>} title={channel.name ?? ''} detail={server.name}><Link className="btn-secondary btn-sm" to={link.path}>Abrir</Link></Card>;
}

function RoomCard({ server, channelId, name, path }: { server: ServerDetail; channelId: string; name: string; path: string }) {
  const inside = useOccupants(server)?.[channelId]?.length ?? 0;
  const { active, join } = useCallStore();
  const navigate = useNavigate();
  const here = active?.channelId === channelId;
  const can = hasPermission(BigInt(server.channelPermissions[channelId] ?? '0'), Permission.CONNECT);
  return (
    <Card icon={<span className="glyph"><Icon name="headphones" size={20} /></span>} title={name} detail={`${server.name} · ${inside ? plural(inside, 'persona en la sala', 'personas en la sala') : 'Sala vacía'}`}>
      {can ? <button type="button" className={here ? 'btn-secondary btn-sm' : 'btn-primary btn-sm'} onClick={() => { if (!here) join({ channelId, name, serverId: server.id, serverName: server.name }); void navigate(path); }}>{here ? 'Abrir sala' : active ? 'Cambiar de sala' : 'Entrar a voz'}</button>
        : <span className="tag">Sin permiso</span>}
    </Card>
  );
}
