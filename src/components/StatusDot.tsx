export type StatusTone = 'ok' | 'warn' | 'danger' | 'muted' | 'pending' | 'heat';

export function StatusDot({ tone, pulse = false }: { tone: StatusTone; pulse?: boolean }) {
  return <span className={`status-dot status-dot--${tone}${pulse ? ' status-dot--pulse' : ''}`} aria-hidden="true" />;
}
