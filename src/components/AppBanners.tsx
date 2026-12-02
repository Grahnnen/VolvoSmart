import { useVehicle } from '../state/VehicleProvider';
import { formatRelative } from '../utils/format';
import { useNow } from '../utils/useNow';
import { Icon } from './Icon';
import { Banner } from './StateViews';

/** Global connectivity notices shown above every page. */
export function AppBanners() {
  const { browserOnline, error, snapshot, refresh } = useVehicle();
  const now = useNow();

  if (!browserOnline) {
    return (
      <Banner tone="warn" icon="cloudOff">
        No internet connection. Showing last known data.
      </Banner>
    );
  }
  if (error && snapshot) {
    return (
      <Banner
        tone="danger"
        icon="alert"
        action={
          <button className="icon-btn" onClick={() => void refresh()} aria-label="Retry">
            <Icon name="refresh" size={18} />
          </button>
        }
      >
        {error}. Showing data from {formatRelative(snapshot.connectivity.lastSeen, now).toLowerCase()}.
      </Banner>
    );
  }
  if (snapshot?.connectivity.status === 'offline') {
    return (
      <Banner tone="info" icon="signal">
        Vehicle offline · last contact {formatRelative(snapshot.connectivity.lastSeen, now).toLowerCase()}
      </Banner>
    );
  }
  return null;
}
