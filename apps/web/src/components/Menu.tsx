import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon, type IconName } from './Icon';

/** Botón con menú desplegable: se cierra con Escape, al elegir o al pulsar fuera. */
export function Menu({ label, icon = 'more_vert', children, trigger, align = 'end', className = '' }: { label: string; icon?: IconName; children: ReactNode; trigger?: ReactNode; align?: 'start' | 'end'; className?: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  // Capa superior del navegador: ninguna tarjeta ni lista con desplazamiento puede cortar el menú.
  useLayoutEffect(() => {
    const el = panel.current;
    if (!open || !el || !root.current) return;
    el.showPopover();
    const at = root.current.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = el;
    const below = at.bottom + 6 + h <= innerHeight - 8 || at.top < innerHeight - at.bottom;
    const clamp = (v: number, max: number) => Math.max(8, Math.min(v, max));
    el.style.left = `${clamp(align === 'end' ? at.right - w : at.left, innerWidth - w - 8)}px`;
    el.style.top = `${clamp(below ? at.bottom + 6 : at.top - 8 - h, innerHeight - h - 8)}px`;
    el.style.transformOrigin = `${below ? 'top' : 'bottom'} ${align === 'end' ? 'right' : 'left'}`;
  }, [open, align]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => {
      const items = [...(root.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])];
      if (e.key === 'Escape') { e.preventDefault(); setOpen(false); root.current?.querySelector('button')?.focus(); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const i = items.indexOf(document.activeElement as HTMLElement);
        items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
      }
    };
    const moved = (e: Event) => !(e.target instanceof Node && panel.current?.contains(e.target)) && setOpen(false);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('scroll', moved, true);
    window.addEventListener('resize', moved);
    document.addEventListener('keydown', key, true);
    root.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus({ preventScroll: true });
    return () => { document.removeEventListener('scroll', moved, true); window.removeEventListener('resize', moved); document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', key, true); };
  }, [open]);
  return (
    <div ref={root} className={`menu ${className}`}>
      <button type="button" className={trigger ? 'menu-trigger' : 'icon-button'} aria-label={label} title={trigger ? undefined : label} aria-haspopup="menu" aria-expanded={open} onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen((v) => !v); }}>
        {trigger ?? <Icon name={icon} />}
      </button>
      {open && <div ref={panel} popover="manual" role="menu" aria-label={label} className="menu-panel" onClick={(e) => { e.stopPropagation(); if ((e.target as HTMLElement).closest('[role^="menuitem"]')) setOpen(false); }}>{children}</div>}
    </div>
  );
}

export function MenuItem({ icon, onClick, danger, checked, children }: { icon?: IconName; onClick: () => void; danger?: boolean; checked?: boolean; children: ReactNode }) {
  return (
    <button type="button" role={checked === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={checked} className={`menu-item ${danger ? 'text-danger' : ''}`} onClick={(e) => { e.preventDefault(); onClick(); }}>
      {icon && <Icon name={icon} size={18} />}<span className="flex-1">{children}</span>{checked && <Icon name="check" size={18} className="text-accent" />}
    </button>
  );
}
