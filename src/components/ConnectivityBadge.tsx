import type { ConnectivityStatus } from '../types';
import { StatusDot } from './StatusDot';

const labels: Record<ConnectivityStatus, string> = { online: 'Online', offline: 'Offline', unknown: 'Unknown' };

export function ConnectivityBadge({ status }: { status: ConnectivityStatus }) {
  const tone = status === 'online' ? 'ok' : status === 'offline' ? 'danger' : 'muted';
  return (
    <span className={`badge badge--${status}`} role="status">
      <StatusDot tone={tone} pulse={status === 'online'} />
      {labels[status]}
    </span>
  );
}
