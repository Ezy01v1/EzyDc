import type { ReactNode } from 'react';
import { Icon } from './Icon';
import { useDialog } from './useDialog';

export function Modal({ title, onClose, children, footer, wide = false, size = '' }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; size?: string }) {
  const dialog = useDialog<HTMLDivElement>(onClose);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div {...dialog} aria-label={title} className={`modal ${wide ? 'modal-wide' : size}`}>
        <header>
          <h2>{title}</h2>
          <button type="button" className="icon-button" aria-label="Cerrar" onClick={onClose}><Icon name="close" /></button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>
  );
}
