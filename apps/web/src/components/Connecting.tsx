import { Logo } from './Logo';

/** Arranque lento: el servidor gratuito se duerme sin uso y tarda cerca de un minuto en despertar. */
export function Connecting({ offline = false, onRetry }: { offline?: boolean; onRetry: () => void }) {
  return (
    <main className="connecting" role="status">
      <Logo size={56} wordmark={false} />
      <h1>{offline ? 'No podemos conectar' : 'Conectando…'}</h1>
      <p>{offline ? 'Revisa tu conexión a internet e inténtalo de nuevo.' : 'El servidor se está encendiendo. Puede tardar hasta un minuto.'}</p>
      {offline ? <button type="button" className="btn-primary" onClick={onRetry}>Reintentar</button> : <span className="connecting-bar" aria-hidden="true" />}
    </main>
  );
}
