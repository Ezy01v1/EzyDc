import { type ReactNode, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from '../../../components/Icon';
import { Logo } from '../../../components/Logo';
import { useDialog } from '../../../components/useDialog';
import { useMediaQuery } from '../../../lib/useMediaQuery';

export interface Tab<T extends string> { id: T; label: string; icon: IconName; hint?: string }

/**
 * Pantalla completa de ajustes. En escritorio, secciones a la izquierda;
 * en móvil, primero la lista (active = null) y luego cada sección con «volver».
 */
export function SettingsShell<T extends string>({ title, heading, tabs, active, onTab, onClose, intro, footer, children }: {
  title: string; heading?: string; tabs: Tab<T>[]; active: T | null; onTab: (t: T | null) => void; onClose: () => void; intro?: ReactNode; footer?: ReactNode; children: ReactNode;
}) {
  const mobile = useMediaQuery('(max-width: 767px)');
  const current = active ?? (mobile ? null : (tabs[0]?.id ?? null));
  const dialog = useDialog<HTMLDivElement>(() => (mobile && active ? onTab(null) : onClose()));
  const content = useRef<HTMLElement>(null);
  useEffect(() => { content.current?.scrollTo(0, 0); }, [current]);
  const label = tabs.find((t) => t.id === current)?.label;

  // Portal: algunas se abren desde paneles con desplazamiento propio.
  return createPortal(
    <div {...dialog} className="settings" aria-label={title} data-view={current ? 'section' : 'menu'}>
      <header className="settings-top">
        {mobile && current ? <button className="back-link" onClick={() => onTab(null)}><Icon name="arrow_back" size={20} /><strong>{label}</strong></button> : mobile ? <strong>{title}</strong> : <Logo />}
        <button className="btn-secondary btn-sm" onClick={onClose}><Icon name="close" size={18} />Cerrar</button>
      </header>
      <div className="settings-layout">
        <nav className="settings-nav" aria-label={title}>
          <h2 data-bare={heading ? undefined : ''}><small>{title}</small>{heading}</h2>
          {intro}
          <div className="settings-tabs">
            {tabs.map((t) => (
              <button key={t.id} aria-current={current === t.id ? 'page' : undefined} onClick={() => onTab(t.id)}>
                <Icon name={t.icon} size={20} /><span><span>{t.label}</span>{t.hint && <small>{t.hint}</small>}</span><Icon name="chevron_right" size={20} className="only-mobile" />
              </button>
            ))}
          </div>
          {footer}
        </nav>
        {current && <main ref={content} className="settings-content"><div>{children}</div></main>}
      </div>
    </div>,
    document.body,
  );
}

export function SettingsHeader({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="settings-head"><div><h1>{title}</h1>{children && <p>{children}</p>}</div>{action}</div>;
}

export function Toggle({ checked, onChange, disabled, label }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label?: string }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)} className="switch"><span /></button>;
}

export function SwitchRow({ title, children, ...toggle }: { title: string; children?: ReactNode; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return <div className="switch-row"><div><strong>{title}</strong>{children && <small>{children}</small>}</div><Toggle {...toggle} label={title} /></div>;
}
