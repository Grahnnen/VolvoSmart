import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export function LoadingView({ label = 'Connecting to your Volvo…' }: { label?: string }) {
  return (
    <div className="state-view" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <p className="state-view__text">{label}</p>
    </div>
  );
}

export function ErrorView({ message, onRetry }: { message: string; onRetry(): void }) {
  return (
    <div className="state-view" role="alert">
      <Icon name="cloudOff" size={34} className="state-view__icon" />
      <h2 className="state-view__title">Unable to reach VolvoSmart</h2>
      <p className="state-view__text">{message}</p>
      <button className="btn btn--secondary" onClick={onRetry}>
        <Icon name="refresh" size={18} /> Try again
      </button>
    </div>
  );
}

export function Banner({
  tone,
  icon,
  children,
  action,
}: {
  tone: 'warn' | 'danger' | 'info';
  icon: IconName;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className={`banner banner--${tone}`} role="status">
      <Icon name={icon} size={18} />
      <span className="banner__text">{children}</span>
      {action}
    </div>
  );
}
