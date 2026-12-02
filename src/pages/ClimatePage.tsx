import { HeaterControl } from '../components/HeaterControl';
import { FutureTag, List, ListRow, Metric, PageHeader, Section } from '../components/Layout';
import { useVehicle } from '../state/VehicleProvider';
import { formatClock, formatReading, formatRelative } from '../utils/format';
import { useNow } from '../utils/useNow';

const exampleSchedules = [
  { id: 1, label: 'Weekday departure', time: '07:15', days: 'Mon – Fri' },
  { id: 2, label: 'Weekend', time: '09:30', days: 'Sat, Sun' },
];

export function ClimatePage() {
  const { snapshot } = useVehicle();
  const now = useNow();
  if (!snapshot) return null;
  const { heater } = snapshot;

  return (
    <div className="page">
      <PageHeader eyebrow="Climate" title="Parking heater" />

      <HeaterControl compact />

      <Section title="Temperature">
        <div className="metrics">
          <Metric
            label="Interior"
            value={formatReading(snapshot.interiorTemperature)}
            unit="°C"
            hint={formatRelative(snapshot.interiorTemperature.updatedAt, now)}
          />
          <Metric
            label="Exterior"
            value={formatReading(snapshot.exteriorTemperature)}
            unit="°C"
            hint={<FutureTag>Sensor planned</FutureTag>}
            placeholder={!snapshot.exteriorTemperature}
          />
        </div>
      </Section>

      <Section title="Heater">
        <List>
          <ListRow label="Run time per start" value={`${heater.runTimeMinutes} min`} />
          <ListRow
            label="Running since"
            value={heater.state === 'running' ? formatClock(heater.runningSince) : '–'}
          />
          <ListRow label="State source" hint="Heater state is shown only when reported by the vehicle" value="Heater feedback" />
        </List>
      </Section>

      <Section title="Schedules" note={<FutureTag />}>
        <List>
          {exampleSchedules.map((s) => (
            <ListRow key={s.id} icon="calendar" label={s.label} hint={s.days} value={`Ready ${s.time}`} muted />
          ))}
        </List>
        <p className="section__footnote">
          Schedules will run on the VolvoSmart service, so they work even when your phone is offline.
        </p>
      </Section>
    </div>
  );
}
