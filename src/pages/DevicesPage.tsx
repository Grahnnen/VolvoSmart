import { useState } from 'react';
import { deviceCatalog, deviceStatusView } from '../components/deviceCatalog';
import { Icon } from '../components/Icon';
import { PageHeader, Section } from '../components/Layout';
import { StatusDot } from '../components/StatusDot';
import { useVehicle } from '../state/VehicleProvider';
import type { Device } from '../types';
import { formatRelative } from '../utils/format';
import { useNow } from '../utils/useNow';

export function DevicesPage() {
  const { devices } = useVehicle();
  const installed = devices.filter((d) => d.status !== 'not-installed');
  const planned = devices.filter((d) => d.status === 'not-installed');
  const online = installed.filter((d) => d.status === 'online').length;

  return (
    <div className="page">
      <PageHeader eyebrow="Devices" title="Modules" aside={<span className="count">{online}/{installed.length} online</span>} />

      <Section title="Installed">
        <ul className="list">
          {installed.map((d) => (
            <DeviceRow key={d.id} device={d} />
          ))}
        </ul>
      </Section>

      {planned.length > 0 && (
        <Section title="Planned">
          <ul className="list">
            {planned.map((d) => (
              <DeviceRow key={d.id} device={d} />
            ))}
          </ul>
        </Section>
      )}

      <p className="section__footnote">
        Every module connects with plug-in or piggy-back connectors and can be removed without trace. The original
        vehicle functions never depend on VolvoSmart.
      </p>
    </div>
  );
}

function DeviceRow({ device }: { device: Device }) {
  const [open, setOpen] = useState(false);
  const now = useNow();
  const meta = deviceCatalog[device.kind];
  const status = deviceStatusView[device.status];

  return (
    <li className={`device${open ? ' is-open' : ''}`}>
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
