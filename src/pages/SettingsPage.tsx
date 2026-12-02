import { useState } from 'react';
import { ConnectivityBadge } from '../components/ConnectivityBadge';
import { FutureTag, List, ListRow, PageHeader, Section } from '../components/Layout';
import { Toggle } from '../components/Toggle';
import { paintById, paints } from '../components/car/paints';
import { useAuth } from '../state/AuthGate';
import { useVehicle } from '../state/VehicleProvider';
import { formatRelative } from '../utils/format';
import { useNow } from '../utils/useNow';

const standalone =
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

export function SettingsPage() {
  const { snapshot, devices, vehicleName, setVehicleName, paintId, setPaintId, apiLabel, simulation, browserOnline, error } = useVehicle();
  const { session, logout } = useAuth();
  const [name, setName] = useState(vehicleName);
  const now = useNow();
  const gateway = devices.find((d) => d.kind === 'gateway');

  const saveName = () => setVehicleName(name.trim());

  return (
    <div className="page">
      <PageHeader eyebrow="Settings" title="Settings" />

      <Section title="Vehicle">
        <label className="field">
          <span className="field__label">Vehicle name</span>
          <input
            className="field__input"
            value={name}
            maxLength={32}
            placeholder="Volvo 945"
            onChange={(e) => setName(e.target.value)}
            onBlur={saveName}
            onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget.blur())}
          />
        </label>
        <div className="field">
          <span className="field__label">Paint · {paintById(paintId).name}</span>
          <div className="swatches" role="radiogroup" aria-label="Paint">
            {paints.map((p) => (
              <button
                key={p.id}
                role="radio"
                aria-checked={p.id === paintId}
                aria-label={p.name}
                className={`swatch${p.id === paintId ? ' is-selected' : ''}`}
                style={{ background: `rgb(${p.rgb.join(',')})` }}
                onClick={() => setPaintId(p.id)}
              />
            ))}
          </div>
        </div>
        <List>
          <ListRow label="Model" value={snapshot ? `${snapshot.vehicle.model} · ${snapshot.vehicle.modelYear}` : '–'} />
          <ListRow label="Registration" value={snapshot?.vehicle.registration ?? '–'} />
          <ListRow label="Vehicle ID" value={snapshot?.vehicle.id ?? '–'} />
        </List>
      </Section>

      <Section title="Connection">
        <List>
          <ListRow label="Service" value={apiLabel} />
          <ListRow label="Service status" value={error ? 'Unreachable' : browserOnline ? 'Connected' : 'No internet'} />
          <ListRow
            label="Vehicle"
            trailing={snapshot && <ConnectivityBadge status={snapshot.connectivity.status} />}
          />
          <ListRow label="Last contact" value={formatRelative(snapshot?.connectivity.lastSeen ?? null, now)} />
        </List>
      </Section>

      <Section title="Gateway">
        <List>
          <ListRow label="Hardware" hint={gateway?.hardware ?? '–'} />
          <ListRow label="Firmware" value={gateway?.firmware ?? '–'} />
        </List>
      </Section>

      <Section title="Application">
        <List>
          <ListRow label="Version" value={__APP_VERSION__} />
          <ListRow label="Build" value={import.meta.env.MODE} />
          <ListRow label="Display" value={standalone ? 'Home screen app' : 'Browser'} />
        </List>
        {!standalone && (
          <p className="section__footnote">
            On iPhone: tap Share in Safari, then “Add to Home Screen” to install VolvoSmart as an app.
          </p>
        )}
      </Section>

      {session && (
        <Section title="Account">
          <List>
            <ListRow label="Signed in as" value={session.username} />
          </List>
          <button className="btn btn--secondary btn--block settings__logout" onClick={() => void logout()}>
            Sign out
          </button>
        </Section>
      )}

      <Section title="Coming later">
        <List>
          <ListRow label="Notifications" hint="Heater started, low battery, connection lost" trailing={<FutureTag>Planned</FutureTag>} muted />
          <ListRow label="Heater run time" hint="Default duration per start" trailing={<FutureTag>Planned</FutureTag>} muted />
          <ListRow label="Units" hint="°C / °F" trailing={<FutureTag>Planned</FutureTag>} muted />
        </List>
      </Section>

      {simulation && (
        <Section title="Simulation" note="Mock service only">
          <List>
            <ListRow
              label="Vehicle offline"
              hint="Gateway stops reporting"
              trailing={
                <Toggle
                  label="Vehicle offline"
                  checked={simulation.settings.vehicleOffline}
                  onChange={(v) => simulation.update({ vehicleOffline: v })}
                />
              }
            />
            <ListRow
              label="Service unreachable"
              hint="API requests fail"
              trailing={
                <Toggle
                  label="Service unreachable"
                  checked={simulation.settings.apiUnavailable}
                  onChange={(v) => simulation.update({ apiUnavailable: v })}
                />
              }
            />
            <ListRow
              label="Heater fails to start"
              hint="Acknowledged, but no running feedback"
              trailing={
                <Toggle
                  label="Heater fails to start"
                  checked={simulation.settings.heaterFailsToStart}
                  onChange={(v) => simulation.update({ heaterFailsToStart: v })}
                />
              }
            />
          </List>
        </Section>
      )}
    </div>
  );
}
