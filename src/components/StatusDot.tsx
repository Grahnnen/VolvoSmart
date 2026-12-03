export type StatusTone = 'ok' | 'warn' | 'danger' | 'muted' | 'pending' | 'heat';

export function StatusDot({ tone }: { tone: StatusTone }) {
  return <span className={'status-dot status-dot--' + tone} aria-hidden="true" />;
}
