import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export function EmptyState({ icon, title, children, action }: { icon: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty-state">
      <span className="empty-icon"><Icon name={icon} size={24} /></span>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ title = 'No se pudo cargar', error, onRetry }: { title?: string; error?: unknown; onRetry?: () => void }) {
  return (
    <div className="empty-state" role="alert">
      <span className="empty-icon empty-icon-danger"><Icon name="error" size={24} /></span>
      <h2>{title}</h2>
      <p>{error instanceof Error && error.message ? error.message : 'Comprueba tu conexión e inténtalo de nuevo.'}</p>
      {onRetry && <button className="btn-primary" onClick={onRetry}><Icon name="sync" size={18} />Reintentar</button>}
    </div>
  );
}

/** Siluetas mientras llega el contenido. */
export function ListSkeleton({ rows = 5, label = 'Cargando' }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} className="skeleton-list">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton-row" aria-hidden="true">
          <span className="skeleton skeleton-avatar" />
          <span className="grid flex-1 gap-2"><span className="skeleton h-3" style={{ width: `${38 + ((i * 17) % 30)}%` }} /><span className="skeleton h-3" style={{ width: `${60 + ((i * 23) % 35)}%` }} /></span>
        </div>
      ))}
    </div>
  );
}
