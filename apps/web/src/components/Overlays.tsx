import { useUi } from '../stores/ui';
import { Icon } from './Icon';
import { Modal } from './Modal';

/** Confirmación y avisos breves, disponibles en toda la app. */
export function Overlays() {
  const confirm = useUi((s) => s.confirm);
  const toast = useUi((s) => s.toast);
  return (
    <>
      {confirm && (
        <Modal
          title={confirm.title}
          onClose={() => confirm.resolve(false)}
          footer={
            <>
              <button className="btn-secondary" onClick={() => confirm.resolve(false)}>Cancelar</button>
              <button className="btn-danger" onClick={() => confirm.resolve(true)}>{confirm.action}</button>
            </>
          }
        >
          <div className="notice notice-danger"><Icon name="warning" />{<div>{confirm.body}</div>}</div>
        </Modal>
      )}
      <div className="toast-region" role="status" aria-live="polite">
        {toast && (
          <div key={toast.id} className={`toast ${toast.tone === 'error' ? 'toast-error' : ''}`}>
            <Icon name={toast.tone === 'error' ? 'error' : 'check_circle'} />
            <span>{toast.text}</span>
            {toast.action && <button className="btn-secondary btn-sm" onClick={() => { toast.action?.run(); useUi.getState().set({ toast: null }); }}>{toast.action.label}</button>}
            <button className="icon-button" aria-label="Cerrar aviso" onClick={() => useUi.getState().set({ toast: null })}><Icon name="close" size={18} /></button>
          </div>
        )}
      </div>
    </>
  );
}
