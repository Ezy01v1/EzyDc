import { Component, type ReactNode } from 'react';
import { useRouteError } from 'react-router';
import { EmptyState } from './States';

interface Props { children: ReactNode; /** Al cambiar a un valor verdadero se vuelve a intentar. */ retryKey?: unknown; onError?: () => void }

/** Un fallo dentro no tumba el resto de la app: deja el hueco vacío y avisa. */
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override componentDidCatch(error: unknown) {
    console.error(error);
    this.props.onError?.();
  }
  override componentDidUpdate(prev: Props) {
    if (this.state.failed && this.props.retryKey && this.props.retryKey !== prev.retryKey) this.setState({ failed: false });
  }
  override render() { return this.state.failed ? null : this.props.children; }
}

/** Último recurso si falla una pantalla entera. */
export function RouteError() {
  const error = useRouteError();
  console.error(error);
  return (
    <main className="page">
      <EmptyState icon="error" title="Algo ha fallado" action={<button type="button" className="btn-primary" onClick={() => window.location.reload()}>Recargar ezyDC</button>}>
        Recarga para continuar. Si estabas en una llamada, tendrás que volver a entrar.
      </EmptyState>
    </main>
  );
}
