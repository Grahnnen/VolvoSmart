import { useMemo } from 'react';
import { CommandProgress } from '../components/CommandProgress';
import { Icon } from '../components/Icon';
import { StatusDot } from '../components/StatusDot';
import { CarViewer, frostAt, type CarMode } from '../components/car/CarViewer';
import { paintById } from '../components/car/paints';
import { heaterAction } from '../components/heater/HeaterButton';
import { useHeaterFlow } from '../components/heater/useHeaterFlow';
import { carPose, currentStatus, quickItems, type FeatureContext, type QuickItem } from '../features';
import { useVehicle } from '../state/VehicleProvider';
import { batteryHealth, formatReading, formatRelative } from '../utils/format';
import { useNow } from '../utils/useNow';

/** Resting voltage shown as an empty and a full bar. */
const BATTERY_EMPTY = 11.6;
const BATTERY_FULL = 12.8;

export function HomePage() {
  const { snapshot, vehicleName, paintId } = useVehicle();
  const heater = useHeaterFlow();
  const now = useNow();

  const online = snapshot?.connectivity.status === 'online';
  const asleep = snapshot?.connectivity.status === 'sleeping';
  const ctx: FeatureContext | null = snapshot ? { snapshot, online, heater } : null;
  const pose = ctx ? carPose(ctx) : null;
  const poseKey = JSON.stringify(pose);
  // Same pose object while nothing changed, so the car only re-renders when it must.
  const stablePose = useMemo(() => pose ?? undefined, [poseKey]);

  if (!snapshot || !ctx) return null;

  const status = currentStatus(ctx);
  const running = snapshot.heater.state === 'running';
  const carMode: CarMode = !online ? 'offline' : heater.view.tone === 'pending' ? 'pending' : running ? 'heating' : 'idle';

  const volts = snapshot.batteryVoltage.value;
  const charge = volts == null ? 0 : Math.min(1, Math.max(0, (volts - BATTERY_EMPTY) / (BATTERY_FULL - BATTERY_EMPTY)));

  // Battery has its own gauge in the hero; the heater tile is the one control.
  const items = quickItems(ctx);
  const heaterItem = items.find((q) => q.id === 'heater');
  const tiles = items.filter((q) => q.id !== 'heater' && q.id !== 'battery');

  return (
    <div className="page page--home">
      <section className="hero">
        <h1 className="hero__title">{vehicleName}</h1>
        <p className="hero__meta">
          {snapshot.vehicle.registration && <span className="plate">{snapshot.vehicle.registration}</span>}
          <span className="hero__online">
            <StatusDot tone={online ? 'ok' : asleep ? 'muted' : 'danger'} />
            {online ? 'Online' : asleep ? 'Asleep' : 'Offline'}
          </span>
        </p>

        <div className={`gauge gauge--${batteryHealth(volts).tone}`}>
          <Icon name="battery" size={18} />
          <span className="gauge__value">{formatReading(snapshot.batteryVoltage, 1)} V</span>
          <span className="gauge__bar" aria-hidden="true">
            <span style={{ width: `${charge * 100}%` }} />
          </span>
          <span className="gauge__value">{batteryHealth(volts).label}</span>
        </div>
        <p className="hero__updated">Updated {formatRelative(snapshot.connectivity.lastSeen, now).toLowerCase()}</p>

        <CarViewer
          paint={paintById(paintId).rgb}
          mode={carMode}
          label={`${vehicleName}, 3D view`}
          registration={snapshot.vehicle.registration}
          frost={frostAt(snapshot.interiorTemperature.value)}
          pose={stablePose}
        />
      </section>

      <section className={`panel panel--${status.tone}`}>
        <div className="panel__head" aria-live="polite">
          <p className="panel__title">{status.headline}</p>
          <p className="panel__detail">{status.detail}</p>
        </div>

        {heater.command && <CommandProgress command={heater.command} onDismiss={heater.dismissCommand} />}

        <nav className="tiles" aria-label="Controls">
          <HeaterTile flow={heater} value={heaterItem?.value ?? ''} />
          {tiles.map((q) => (
            <LinkTile key={q.id} item={q} />
          ))}
        </nav>
      </section>

      {heater.sheets}
    </div>
  );
}

function HeaterTile({ flow, value }: { flow: ReturnType<typeof useHeaterFlow>; value: string }) {
  const a = heaterAction(flow);
  const on = a.stop && !a.pending;
  return (
    <button
      className={`tile tile--control${on ? ' is-on' : ''}${a.pending ? ' is-pending' : ''}`}
      disabled={a.disabled}
      onClick={a.onClick}
      aria-label={a.label}
    >
      <span className="tile__icon">
        {a.pending ? <span className="spinner spinner--sm" aria-hidden="true" /> : <Icon name="flame" size={22} />}
      </span>
      <span className="tile__label">Heater</span>
      <span className="tile__value">{a.pending ? flow.view.title : value}</span>
    </button>
  );
}

function LinkTile({ item }: { item: QuickItem }) {
  return (
    <a
      className={`tile${item.tone && item.tone !== 'default' ? ` is-${item.tone}` : ''}`}
      href={item.href}
      aria-label={`${item.label}: ${item.value}`}
    >
      <span className="tile__icon">
        <Icon name={item.icon} size={22} />
      </span>
      <span className="tile__label">{item.label}</span>
      <span className="tile__value">{item.value}</span>
    </a>
  );
}
