import type { DmChannelDto, ServerListItem } from '@ezydc/shared';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState, lazy, Suspense } from 'react';
import { Link } from 'react-router';
import { api } from '../../lib/api';
import { initials } from '../../lib/format';
import { qk } from '../../lib/queryClient';
import { mentionCount, useReadIndex } from '../../lib/unread';
import { AddServerModal } from './modals/AddServerModal';
import { Icon } from '../../components/Icon';
const RecentMentions = lazy(() => import('./RecentMentions'));

export function ServerRail({ servers, activeId }: { servers: ServerListItem[]; activeId?: string }) {
  const [adding, setAdding] = useState(false);
  const [inbox, setInbox] = useState(false);
  const idx = useReadIndex();
  const { data: dms = [] } = useQuery({ queryKey: qk.dms, queryFn: () => api<DmChannelDto[]>('/users/me/channels') });
  const dmMentions = dms.reduce((n, d) => n + mentionCount(idx, d.id), 0);
  const isHome = !activeId || activeId === '@me';

  return (
    <nav aria-label="Servidores" className="server-rail">
      <Link className="ezy-brand" to="/channels/@me" aria-label="Inicio de ezyDC">e<span>z</span></Link>
      <RailItem to="/channels/@me" label="Mensajes directos" active={isHome} unread={false} mentions={dmMentions}>
        <Icon name="chat" size={21} />
      </RailItem>
      <div className="mx-auto h-0.5 w-8 rounded bg-surface-3" />
      <button className="app-icon-button rail-inbox" title="Menciones recientes" aria-label="Menciones recientes" onClick={() => setInbox(true)}><Icon name="bell" size={19} /></button>
      {inbox && <Suspense fallback={null}><RecentMentions onClose={() => setInbox(false)} /></Suspense>}
      {servers.map((s) => (
        <RailItem key={s.id} to={`/channels/${s.id}`} label={s.name} active={s.id === activeId} unread={s.unread} mentions={s.mentions}>
          {s.iconUrl ? (
            <img src={s.iconUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
          ) : (
            <span className="text-sm font-semibold">{initials(s.name)}</span>
          )}
        </RailItem>
      ))}
      <button
        title="Añadir un servidor"
        onClick={() => setAdding(true)}
        className="rail-add"
      >
        <Icon name="plus" size={21} />
      </button>
      {adding && <AddServerModal onClose={() => setAdding(false)} />}
    </nav>
  );
}

function RailItem({
  to,
  label,
  active,
  unread,
  mentions,
  children,
}: {
  to: string;
  label: string;
  active: boolean;
  unread: boolean;
  mentions: number;
  children: ReactNode;
}) {
  const a11y = mentions ? `${label}, ${mentions} menciones` : unread ? `${label}, no leído` : label;
  return (
    <div className="group relative flex w-full shrink-0 justify-center">
      <span
        className={`absolute top-1/2 left-0 w-1 -translate-y-1/2 rounded-r bg-fg transition-all ${
          active ? 'h-10' : unread ? 'h-2 group-hover:h-5' : 'h-0 group-hover:h-5'
        }`}
      />
      <Link
        to={to}
        title={label}
        aria-label={a11y}
        aria-current={active ? 'page' : undefined}
        className={`rail-item relative grid h-12 w-12 place-items-center transition-all ${
          active ? 'rounded-2xl bg-accent text-white' : 'rounded-3xl bg-surface-2 hover:rounded-2xl hover:bg-accent hover:text-white'
        }`}
      >
        <span className="grid h-full w-full place-items-center overflow-hidden rounded-[inherit]">{children}</span>
        {mentions > 0 && <Badge n={mentions} className="-right-1 -bottom-1 border-4 border-surface-0" />}
      </Link>
    </div>
  );
}

export function Badge({ n, className = '' }: { n: number; className?: string }) {
  return (
    <span className={`absolute grid h-5 min-w-5 place-items-center rounded-full bg-danger px-1 text-[0.7rem] font-bold text-white ${className}`}>
      {n > 99 ? '99+' : n}
    </span>
  );
}
