import { CommandProgress } from '../components/CommandProgress';
import { HeaterButton } from '../components/heater/HeaterButton';
import { useHeaterFlow } from '../components/heater/useHeaterFlow';
import { FutureTag, List, ListRow, PageHeader, Section } from '../components/Layout';
import { formatClock, formatReading, formatRelative } from '../utils/format';
import { useNow } from '../utils/useNow';

const RING = 2 * Math.PI * 92;
/** 72 fine ticks around the inner ring, one every 5 degrees. */
const TICK_GAP = (2 * Math.PI * 84) / 72 - 0.6;

export function ClimatePage() {
  const heater = useHeaterFlow();
  const now = useNow();
  const { snapshot, view, elapsed, online } = heater;
  if (!snapshot) return null;

  const running = snapshot.heater.state === 'running';
  const pending = view.tone === 'pending';
  const fraction = running ? 1 : 0;
  const interior = formatReading(snapshot.interiorTemperature);

  let state: string;
  if (pending) state = view.title === 'Starting' ? 'Starting…' : 'Stopping…';
  else if (running) state = elapsed ? `On · ${elapsed} min` : 'On · just started';
  else if (!online) state = 'Offline';
  else if (snapshot.heater.state === 'unknown') state = 'Heater status unknown';
  else if (snapshot.heater.state === 'fault') state = 'Heater fault';
  else state = 'Heater off';

  return (
    <div className="page">
      <PageHeader title="Climate" />

      <div className={`dial dial--${running ? 'on' : pending ? 'pending' : online ? 'off' : 'offline'}`}>
        <svg className="dial__ring" viewBox="0 0 200 200" aria-hidden="true">
          <circle className="dial__ticks" cx="100" cy="100" r="84" strokeDasharray={`0.6 ${TICK_GAP}`} />
          <circle className="dial__track" cx="100" cy="100" r="92" />
          <circle
            className="dial__arc"
            cx="100"
            cy="100"
            r="92"
            strokeDasharray={RING}
            strokeDashoffset={pending ? RING * 0.8 : RING * (1 - fraction)}
          />
        </svg>
        <div className="dial__center">
          <span className="dial__label">Inside</span>
          <span className="dial__temp">
            {interior}
            {interior !== '–' && <span className="dial__deg">°</span>}
          </span>
          <span className="dial__state" aria-live="polite">
            {state}
          </span>
        </div>
      </div>

      <div className="climate-actions">
        <HeaterButton flow={heater} />
        {snapshot.heater.state !== 'unknown' && <p className="climate-actions__note">The heater's own timer switches it off. You can stop it here at any time.</p>}
      </div>

      {heater.command && <CommandProgress command={heater.command} onDismiss={heater.dismissCommand} />}

      <Section title="Temperature">
        <List>
          <ListRow
            label="Inside"
            hint={`Updated ${formatRelative(snapshot.interiorTemperature.updatedAt, now).toLowerCase()}`}
            value={interior === '–' ? '–' : `${interior} °C`}
          />
          <ListRow
            label="Outside"
            hint="Needs an outdoor sensor"
            value={snapshot.exteriorTemperature ? `${formatReading(snapshot.exteriorTemperature)} °C` : <FutureTag>Planned</FutureTag>}
            muted={!snapshot.exteriorTemperature}
          />
          {running && <ListRow label="Running since" value={formatClock(snapshot.heater.runningSince)} />}
        </List>
      </Section>

      <Section title="Schedules">
        <List>
          <ListRow icon="calendar" label="Warm by departure time" value={<FutureTag>Planned</FutureTag>} muted />
        </List>
        <p className="section__footnote">
          Schedules will run on the VolvoSmart service, so they work even when your phone is offline.
        </p>
      </Section>

      <p className="section__footnote">
        The heater is only shown as running when the heater itself reports it, never just because a command was sent.
      </p>

      {heater.sheets}
    </div>
  );
}
