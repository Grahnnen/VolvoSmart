import { CommandProgress } from '../components/CommandProgress';
import { ConnectivityBadge } from '../components/ConnectivityBadge';
import { CarViewer, type CarMode } from '../components/car/CarViewer';
import { paintById } from '../components/car/paints';
import { useHeaterFlow } from '../components/heater/useHeaterFlow';
import { Shortcuts, type Shortcut } from '../components/Shortcuts';
import { useVehicle } from '../state/VehicleProvider';
import { batteryHealth, formatReading, formatRelative } from '../utils/format';
import { useNow } from '../utils/useNow';

export function HomePage() {
  const { snapshot, vehicleName, paintId } = useVehicle();
  const heater = useHeaterFlow();
  const now = useNow();
  if (!snapshot) return null;

  const online = snapshot.connectivity.status === 'online';
  const battery = batteryHealth(snapshot.batteryVoltage.value);
  const { view, remaining } = heater;

  const carMode: CarMode = !online
    ? 'offline'
    : view.tone === 'pending'
      ? 'pending'
      : snapshot.heater.state === 'running'
        ? 'heating'
        : 'idle';

  const heaterStatus =
    view.tone === 'active' && remaining !== null ? `${remaining} min` : view.tone === 'pending' ? `${view.title}…` : view.title;

  const shortcuts: Shortcut[] = [
    {
      id: 'heater',
      label: 'Heater',
      icon: 'flame',
      status: heaterStatus,
      tone: view.tone,
      disabled: !view.canStart && !view.canStop,
      onPress: heater.toggle,
    },
    { id: 'lock', label: 'Lock', icon: 'lock', comingSoon: true },
    { id: 'locate', label: 'Locate', icon: 'pin', comingSoon: true },
    { id: 'schedule', label: 'Schedule', icon: 'calendar', status: 'Climate', href: '#/climate' },
  ];

  return (
    <div className="page page--home">
      <header className="hero">
        <p className="wordmark">VolvoSmart</p>
        <div className="hero__row">
          <div>
            <h1 className="hero__title">{vehicleName}</h1>
            <p className="hero__sub">
              {snapshot.vehicle.registration && <span className="plate">{snapshot.vehicle.registration}</span>}
              {snapshot.vehicle.model} · {snapshot.vehicle.modelYear} · {formatRelative(snapshot.connectivity.lastSeen, now)}
            </p>
          </div>
          <ConnectivityBadge status={snapshot.connectivity.status} />
        </div>
      </header>

      <CarViewer
        paint={paintById(paintId).rgb}
        mode={carMode}
        label={`${vehicleName}, 3D overview`}
        registration={snapshot.vehicle.registration}
      />

      <dl className="glance">
        <div>
          <dt>Interior</dt>
          <dd>
            {formatReading(snapshot.interiorTemperature)}
            <small>°C</small>
          </dd>
        </div>
        <div>
          <dt>Battery</dt>
          <dd>
            {formatReading(snapshot.batteryVoltage, 1)}
            <small>V</small>
            <span className={`glance__dot tone-${battery.tone}`} title={battery.label} />
          </dd>
        </div>
        <div>
          <dt>Heater</dt>
          <dd className={`glance__heater glance__heater--${view.tone}`}>{view.title}</dd>
        </div>
      </dl>

      <Shortcuts items={shortcuts} />

      {heater.command && <CommandProgress command={heater.command} onDismiss={heater.dismissCommand} />}
      {heater.sheets}
    </div>
  );
}
