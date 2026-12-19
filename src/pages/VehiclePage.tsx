import { GpsSection } from './GpsSection';
import { useState } from 'react';
import { CarViewer, frostAt } from '../components/car/CarViewer';
import { paintById } from '../components/car/paints';
import { ConnectivityBadge } from '../components/ConnectivityBadge';
import { deviceCatalog, deviceStatusView } from '../components/deviceCatalog';
import { Icon } from '../components/Icon';
import { FutureTag, List, ListRow, PageHeader, Section } from '../components/Layout';
import { StatusDot } from '../components/StatusDot';
import { useHeaterFlow } from '../components/heater/useHeaterFlow';
import { carPose } from '../features';
import { useVehicle } from '../state/VehicleProvider';
import type { Device } from '../types';
import { batteryHealth, formatReading, formatRelative, signalLabel } from '../utils/format';
import { useNow } from '../utils/useNow';
import { ignitionLabel } from './labels';

export function VehiclePage() {
  const { snapshot, vehicleName, devices, paintId } = useVehicle();
  const now = useNow();
  const heater = useHeaterFlow();
  if (!snapshot) return null;

  const battery = batteryHealth(snapshot.batteryVoltage.value);
  const c = snapshot.connectivity;
  const online = c.status === 'online';
  const installed = devices.filter((d) => d.status !== 'not-installed');
  const planned = devices.filter((d) => d.status === 'not-installed');
  const modulesOnline = installed.filter((d) => d.status === 'online').length;
  const subtitle = [snapshot.vehicle.model, snapshot.vehicle.modelYear].filter(Boolean).join(' · ');

  return (
    <div className="page">
      <PageHeader
        title={vehicleName}
        subtitle={
          <>
            {snapshot.vehicle.registration && <span className="plate">{snapshot.vehicle.registration}</span>}
            {subtitle && <span>{subtitle}</span>}
          </>
        }
      />

      <CarViewer
        paint={paintById(paintId).rgb}
        mode={!online ? 'offline' : snapshot.heater.state === 'running' ? 'heating' : 'idle'}
        label={`${vehicleName}, 3D view`}
        registration={snapshot.vehicle.registration}
        frost={frostAt(snapshot.interiorTemperature.value)}
        pose={carPose({ snapshot, online, heater })}
      />

      <Section title="Status">
        <List>
          <ListRow
            icon="battery"
            label="Battery"
            hint={<span className={`tone-${battery.tone}`}>{battery.label}</span>}
            value={`${formatReading(snapshot.batteryVoltage, 2)} V`}
          />
          <ListRow icon="key" label="Ignition" hint="Read only" value={ignitionLabel[snapshot.ignition]} />
          {snapshot.body && (
            <>
              <ListRow
                icon={snapshot.body.locks === 'unlocked' ? 'unlock' : 'lock'}
                label="Locks"
                value={snapshot.body.locks === 'locked' ? 'Locked' : snapshot.body.locks === 'unlocked' ? 'Unlocked' : '–'}
              />
              <ListRow
                icon="car"
                label="Doors and tailgate"
                value={Object.values(snapshot.body.openings).some(Boolean) ? 'Open' : 'Closed'}
              />
            </>
          )}
        </List>
      </Section>

      {snapshot.bench?.gps && <GpsSection lte />}

      <Section title="Connection" note={<ConnectivityBadge status={c.status} />}>
        <List>
          <ListRow label="Last contact" value={formatRelative(c.lastSeen, now)} />
          <ListRow label="Network" value={online ? (c.network ?? '–') : '–'} />
          <ListRow
            label="Signal"
            value={online && c.signalDbm != null ? `${signalLabel(c.signalDbm)} · ${c.signalDbm} dBm` : '–'}
          />
        </List>
      </Section>

      <Section
        title="Modules"
        note={
          <span className="count">
            {modulesOnline} of {installed.length} online
          </span>
        }
      >
        <ul className="list">
          {installed.map((d) => (
            <DeviceRow key={d.id} device={d} />
          ))}
          {planned.map((d) => (
            <DeviceRow key={d.id} device={d} />
          ))}
        </ul>
        <p className="section__footnote">
          Every module uses plug-in or piggy-back connectors and can be removed without trace. The car never depends on
          VolvoSmart to work.
        </p>
      </Section>

      {!snapshot.bench?.gps && <Section title="Location" note={<FutureTag />}>
        <div className="map-placeholder" role="img" aria-label="Map placeholder, GPS not installed">
          <div className="map-placeholder__grid" />
          <Icon name="pin" size={28} />
          <span>The car's position will show here once a GPS module is installed.</span>
        </div>
      </Section>}
    </div>
  );
}

function DeviceRow({ device }: { device: Device }) {
  const [open, setOpen] = useState(false);
  const now = useNow();
  const meta = deviceCatalog[device.kind];
  const status = deviceStatusView[device.status];

  return (
    <li className={`device${open ? ' is-open' : ''}${device.status === 'not-installed' ? ' device--planned' : ''}`}>
      <button className="device__head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="device__icon">
          <Icon name={meta.icon} />
        </span>
        <span className="row__main">
          <span className="row__label">{device.name}</span>
          <span className="row__hint">
            {meta.label} · {device.hardware}
          </span>
        </span>
        <span className="device__status">
          <StatusDot tone={status.tone} />
          {status.label}
        </span>
        <Icon name="chevron" size={16} className="device__chevron" />
      </button>
      {open && (
        <dl className="device__details">
          {device.installation && (
            <>
              <dt>Installation</dt>
              <dd>{device.installation}</dd>
            </>
          )}
          {device.firmware && (
            <>
              <dt>Firmware</dt>
              <dd>{device.firmware}</dd>
            </>
          )}
          {Object.entries(device.details ?? {}).map(([k, v]) => (
            <div key={k} className="device__pair">
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
          <dt>Last seen</dt>
          <dd>{formatRelative(device.lastSeen, now)}</dd>
        </dl>
      )}
    </li>
  );
}
