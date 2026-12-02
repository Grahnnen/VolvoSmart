import { useMemo } from 'react';
import { CommandProgress } from '../components/CommandProgress';
import { ConnectivityBadge } from '../components/ConnectivityBadge';
import { Icon } from '../components/Icon';
import { CarViewer, type CarMode } from '../components/car/CarViewer';
import { paintById } from '../components/car/paints';
import { HeaterButton } from '../components/heater/HeaterButton';
import { useHeaterFlow } from '../components/heater/useHeaterFlow';
import { carPose, currentStatus, quickItems, type FeatureContext, type QuickItem } from '../features';
import { useVehicle } from '../state/VehicleProvider';
import { formatRelative } from '../utils/format';
import { useNow } from '../utils/useNow';

export function HomePage() {
  const { snapshot, vehicleName, paintId } = useVehicle();
  const heater = useHeaterFlow();
  const now = useNow();

  const online = snapshot?.connectivity.status === 'online';
  const ctx: FeatureContext | null = snapshot ? { snapshot, online, heater } : null;
  const pose = ctx ? carPose(ctx) : null;
  const poseKey = JSON.stringify(pose);
  // Same pose object while nothing changed, so the car only re-renders when it must.
  const stablePose = useMemo(() => pose ?? undefined, [poseKey]);

  if (!snapshot || !ctx) return null;

  const status = currentStatus(ctx);
  const running = snapshot.heater.state === 'running';
  const carMode: CarMode = !online ? 'offline' : heater.view.tone === 'pending' ? 'pending' : running ? 'heating' : 'idle';

  return (
    <div className="page page--home">
      <header className="topbar">
        <div>
          <h1 className="topbar__title">{vehicleName}</h1>
          <p className="topbar__sub">
            {snapshot.vehicle.registration && <span className="plate">{snapshot.vehicle.registration}</span>}
            <span>Updated {formatRelative(snapshot.connectivity.lastSeen, now).toLowerCase()}</span>
          </p>
        </div>
        <ConnectivityBadge status={snapshot.connectivity.status} />
      </header>

      <CarViewer
        paint={paintById(paintId).rgb}
        mode={carMode}
        label={`${vehicleName}, 3D view. Drag to rotate.`}
        registration={snapshot.vehicle.registration}
        pose={stablePose}
      />

      <nav className="quick" aria-label="Vehicle status">
        {quickItems(ctx).map((q) => (
          <QuickButton key={q.id} item={q} />
        ))}
      </nav>

      {heater.command && <CommandProgress command={heater.command} onDismiss={heater.dismissCommand} />}

      <section className={`dock dock--${status.tone}`} aria-live="polite">
        <div className="dock__text">
          <p className="dock__title">{status.headline}</p>
          <p className="dock__detail">{status.detail}</p>
        </div>
        <HeaterButton flow={heater} round />
      </section>

      {heater.sheets}
    </div>
  );
}

function QuickButton({ item }: { item: QuickItem }) {
  return (
    <a
      className={`quick__item${item.tone && item.tone !== 'default' ? ` is-${item.tone}` : ''}`}
      href={item.href}
      aria-label={`${item.label}: ${item.value}`}
    >
      <span className="quick__icon">
        <Icon name={item.icon} size={20} />
      </span>
      <span className="quick__value">{item.value}</span>
    </a>
  );
}
