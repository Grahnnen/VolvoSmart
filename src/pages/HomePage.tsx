import { useMemo } from 'react';
import { CommandProgress } from '../components/CommandProgress';
import { Icon } from '../components/Icon';
import { StatusDot } from '../components/StatusDot';
import { CarViewer, frostAt, type CarMode } from '../components/car/CarViewer';
import { paintById } from '../components/car/paints';
import { HeaterButton } from '../components/heater/HeaterButton';
import { useHeaterFlow } from '../components/heater/useHeaterFlow';
import { carPose, currentStatus, quickItems, type FeatureContext, type QuickItem } from '../features';
import { useVehicle } from '../state/VehicleProvider';
import { batteryHealth, formatRelative } from '../utils/format';
import { useNow } from '../utils/useNow';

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
  const health = batteryHealth(snapshot.batteryVoltage.value);

  // The heater lives in the climate card; everything else is a status row.
  const rows = quickItems(ctx).filter((q) => q.id !== 'heater');
  const connection = online ? 'Online' : asleep ? 'Asleep' : 'Offline';

  return (
    <div className="page page--home">
      <header className="home-head">
        <h1 className="home-head__title">{vehicleName}</h1>
        <p className="home-head__meta">
          {snapshot.vehicle.registration && <span className="plate">{snapshot.vehicle.registration}</span>}
          <span className="home-head__conn">
            <StatusDot tone={online ? 'ok' : asleep ? 'muted' : 'danger'} />
            {connection} · {formatRelative(snapshot.connectivity.lastSeen, now).toLowerCase()}
          </span>
        </p>
      </header>

      <div className="stage">
        <CarViewer
          paint={paintById(paintId).rgb}
          mode={carMode}
          label={`${vehicleName}, 3D view`}
          registration={snapshot.vehicle.registration}
          frost={frostAt(snapshot.interiorTemperature.value)}
          pose={stablePose}
        />
      </div>

      <p className={`home-status home-status--${status.tone}`} aria-live="polite">
        <span className="home-status__headline">{status.headline}</span>
        <span className="home-status__detail">{status.detail}</span>
      </p>

      <section className="card card--climate" aria-labelledby="climate-title">
        <div className="card__head">
          <span className={`card__icon${running ? ' is-on' : ''}`} aria-hidden="true">
            <Icon name="flame" size={20} />
          </span>
          <div className="card__titles">
            <h2 id="climate-title" className="card__title">
              Climate
            </h2>
            <p className="card__sub">{online && snapshot.heater.state === 'unknown' ? 'No heater feedback' : heaterSummary(heater, running)}</p>
          </div>
          <a className="card__link" href="#/climate" aria-label="Climate details">
            <Icon name="chevron" size={18} />
          </a>
        </div>
        {heater.command && <CommandProgress command={heater.command} onDismiss={heater.dismissCommand} />}
        <HeaterButton flow={heater} />
      </section>

      <section className="home-list" aria-labelledby="status-title">
        <h2 id="status-title" className="home-list__title">
          Status
        </h2>
        <ul className="list">
          {rows.map((q) => (
            <StatusRow key={q.id} item={q} hint={q.id === 'battery' ? health : undefined} />
          ))}
        </ul>
      </section>

      {heater.sheets}
    </div>
  );
}

function heaterSummary(heater: ReturnType<typeof useHeaterFlow>, running: boolean) {
  if (heater.view.tone === 'pending') return `${heater.view.title}…`;
  if (running) return heater.elapsed ? `Heating · ${heater.elapsed} min` : 'Heating · just started';
  if (!heater.online) return 'Unavailable while offline';
  return 'Parking heater off';
}

function StatusRow({ item, hint }: { item: QuickItem; hint?: { label: string; tone: string } }) {
  return (
    <li>
      <a className={`row row--link${item.tone === 'warn' ? ' is-warn' : ''}`} href={item.href}>
        <Icon name={item.icon} className="row__icon" />
        <span className="row__main">
          <span className="row__label">{item.label}</span>
          {hint && <span className={`row__hint tone-${hint.tone}`}>{hint.label}</span>}
        </span>
        <span className="row__value">{item.value}</span>
        <Icon name="chevron" size={16} className="row__chevron" />
      </a>
    </li>
  );
}
