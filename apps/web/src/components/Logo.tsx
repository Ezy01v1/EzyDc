/** Marca «Pulso» (B1): tres barras de voz que forman un globo; el punto es quien habla. */
export function Logo({ size = 26, wordmark = true }: { size?: number; wordmark?: boolean }) {
  return (
    <span className="ezy-logo">
      <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" focusable="false">
        <path
          fill="var(--accent-fill)"
          d="M9 29A6 6 0 0 1 21 29V37A1.75 1.75 0 0 0 24.5 37V21.5A6 6 0 0 1 36.5 21.5V41A6 6 0 0 1 30.5 47H26L15.6 56.2A1.6 1.6 0 0 1 13 55V46.2A9 9 0 0 1 9 38.7ZM40 15.5A6 6 0 0 1 52 15.5V38.5A6 6 0 0 1 40 38.5Z"
        />
        <circle cx="56.5" cy="7" r="3.9" fill="var(--logo-dot)" />
      </svg>
      {wordmark && <span className="ezy-wordmark">ezyDC</span>}
    </span>
  );
}
