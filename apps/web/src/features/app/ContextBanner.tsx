import type { ReactNode } from 'react';
import type { PresenceStatus, UserPublic } from '@ezydc/shared';
import { Avatar } from '../../components/Avatar';
import { Icon } from '../../components/Icon';

const STATUS: Record<PresenceStatus, string> = { ONLINE: 'En línea', IDLE: 'Ausente', DND: 'No molestar', OFFLINE: 'Desconectado' };
export function ContextBanner({ title, eyebrow, subtitle, user, presence, about, detail, action, bannerUrl }: {
  title: string; eyebrow: string; subtitle?: string; user?: UserPublic | null; presence?: PresenceStatus; about?: string | null; detail?: ReactNode; action?: ReactNode; bannerUrl?: string | null;
}) {
  return <section className="context-banner" aria-label={eyebrow}>
    <div className="banner-art">{bannerUrl && <img className="banner-cover" src={bannerUrl} alt="" />}<span className="banner-orbit" /><span className="banner-orbit second" />{user ? <Avatar user={user} size={64} /> : <span className="banner-monogram" aria-hidden="true"><Icon name="chat" size={32} /></span>}<span className="banner-star" aria-hidden="true">✦</span></div>
    <div className="banner-identity"><span className="eyebrow">{eyebrow}</span><h1 title={title}>{title}</h1><div className="banner-meta">{subtitle && <span>{subtitle}</span>}{presence && <span className={`presence-label presence-${presence.toLowerCase()}`}><span />{STATUS[presence]}</span>}</div></div>
    {(about || detail) && <div className="banner-about"><span className="eyebrow">{user ? 'SOBRE MÍ' : 'EN ESTE ESPACIO'}</span>{about && <p>{about}</p>}{detail && <div>{detail}</div>}</div>}
    {action && <div className="banner-actions">{action}</div>}
  </section>;
}
