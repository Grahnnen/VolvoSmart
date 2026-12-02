import { ConnectivityBadge } from '../components/ConnectivityBadge';
import { Icon } from '../components/Icon';
import { FutureTag, List, ListRow, Metric, PageHeader, Section } from '../components/Layout';
import { useVehicle } from '../state/VehicleProvider';
import { batteryHealth, formatReading, formatRelative, signalLabel } from '../utils/format';
import { useNow } from '../utils/useNow';
import { ignitionLabel } from './labels';

export function VehiclePage() {
  const { snapshot, vehicleName } = useVehicle();
  const now = useNow();
  if (!snapshot) return null;

  const battery = batteryHealth(snapshot.batteryVoltage.value);
  const c = snapshot.connectivity;

  return (
    <div className="page">
      <PageHeader
        eyebrow={[snapshot.vehicle.registration, snapshot.vehicle.model, snapshot.vehicle.modelYear].filter(Boolean).join(' · ')}
        title={vehicleName}
      />

      <Section title="Electrical">
        <div className="metrics">
          <Metric
            label="Battery voltage"
            value={formatReading(snapshot.batteryVoltage, 2)}
            unit="V"
            hint={<span className={`tone-${battery.tone}`}>{battery.label}</span>}
          />
          <Metric label="Ignition" value={ignitionLabel[snapshot.ignition]} hint="Read-only sense input" />
        </div>
      </Section>

      <Section title="Gateway connectivity" note={<ConnectivityBadge status={c.status} />}>
        <List>
          <ListRow label="Last contact" value={formatRelative(c.lastSeen, now)} />
          <ListRow label="Network" value={c.status === 'online' ? (c.network ?? '–') : '–'} />
          <ListRow
            label="Signal"
            value={c.status === 'online' && c.signalDbm != null ? `${signalLabel(c.signalDbm)} · ${c.signalDbm} dBm` : '–'}
          />
        </List>
      </Section>

      <Section title="Location" note={<FutureTag />}>
        <div className="map-placeholder" role="img" aria-label="Map placeholder, GPS not installed">
          <div className="map-placeholder__grid" />
          <Icon name="pin" size={28} />
          <span>GPS position will appear here once a positioning module is installed.</span>
        </div>
      </Section>
    </div>
  );
}
