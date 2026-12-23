export function SpaceOverview({ title = 'Tu gente. Tu espacio.', subtitle = 'Un lugar para conectar', label = 'TU ESPACIO' }: { title?: string; subtitle?: string; label?: string }) {
  return <section className="space-overview" aria-label={label}>
    <span className="eyebrow">{label}</span>
    <strong>{title}</strong>
    <span className="overview-subtitle"><span className="status-dot" />{subtitle}</span>
    <span className="overview-symbol" aria-hidden="true">✳</span>
  </section>;
}
