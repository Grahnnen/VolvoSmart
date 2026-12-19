import { List, ListRow, Section } from '../components/Layout';
import { useVehicle } from '../state/VehicleProvider';
import { useNow } from '../utils/useNow';
import './satellite-signals.css';
const gpsLabels = {
  starting: 'Starting',
  searching: 'Searching',
  fixed: 'Position acquired',
  invalid: 'Invalid reading',
  unavailable: 'No GPS data',
};

export function GpsSection({ lte = false }: { lte?: boolean }) {
  const { snapshot, error } = useVehicle();
  const now = useNow(1000);
  if (!snapshot) return null;
  const { connectivity, bench } = snapshot;
  const maxAge = lte ? 135000 : 10000;
  const online = !error && connectivity.status === 'online' && connectivity.lastSeen &&
    now - Date.parse(connectivity.lastSeen) <= maxAge;
  const gps = online ? bench?.gps : null;
  const sky = gps?.sky && now - Date.parse(gps.sky.updatedAt) <= maxAge ? gps.sky : null;
  const position = gps?.state === 'fixed' && snapshot.position &&
    now - Date.parse(snapshot.position.updatedAt) < maxAge ? snapshot.position : null;
  const gpsLabel = !online ? 'Board offline' : !gps ? 'Update firmware'
    : gps.state === 'fixed' && !position ? 'Waiting for update' : gpsLabels[gps.state];

  return <>
      <Section title="GPS" note="A7670E">
        <List>
          <ListRow icon="gps" label="Receiver" value={<span role="status">{gpsLabel}</span>} />
          <ListRow icon="signal" label="Satellites in view" value={sky?.satellites.length ?? '—'} />
          <ListRow label="Satellites used" value={gps?.satellites ?? '—'} />
          {position && <>
            <ListRow label="Latitude" value={position.latitude.toFixed(6) + '°'} />
            <ListRow label="Longitude" value={position.longitude.toFixed(6) + '°'} />
            {gps?.hdop != null && <ListRow label="HDOP" value={gps.hdop.toFixed(1)} />}
            <ListRow label="Position updated" value={new Date(position.updatedAt).toLocaleTimeString()} />
          </>}
        </List>
        {lte && position && <a className="btn btn--secondary btn--block" target="_blank" rel="noreferrer"
          href={`https://maps.apple.com/?ll=${position.latitude},${position.longitude}&q=Volvo`}>
          Open in Apple Maps
        </a>}
        {lte && <p className="section__footnote">Latest report · {connectivity.lastSeen ? new Date(connectivity.lastSeen).toLocaleTimeString() : '—'} · Updates every 2 minutes</p>}
        {gps?.state === 'searching' && <p className="section__footnote">
          Waiting for a fix. Keep the ceramic side of the square antenna facing the sky.
        </p>}
        {gps?.state === 'unavailable' && <p className="section__footnote">
          The board is connected. Waiting for the GPS receiver to respond.
        </p>}
      </Section>
      {gps && <Section title="Satellite signals" note="C/N₀ · dB-Hz">
        {!sky ? <p className="section__footnote">Waiting for a complete satellite report.</p>
          : sky.satellites.length === 0 ? <p className="section__footnote" role="status">
            No satellites in view. Signal levels will appear here as soon as the receiver finds one.
          </p> : <>
            <List>
              {sky.satellites.map(({ constellation, id, cno }) => (
                <li key={constellation + id} className="satellite-signal">
                  <span>{constellation} {String(id).padStart(2, '0')}</span>
                  <span className="satellite-signal__track" aria-hidden="true">
                    {cno != null && <span style={{ width: `${Math.min(cno / 60, 1) * 100}%` }} />}
                  </span>
                  <strong>{cno ?? '—'}</strong>
                </li>
              ))}
            </List>
            <p className="section__footnote">
              Higher values mean stronger signals. Bars span 0–60 dB-Hz. A dash means no reading.
            </p>
          </>}
        {sky && <p className="section__footnote">
          Satellite report · {new Date(sky.updatedAt).toLocaleTimeString()}
        </p>}
      </Section>}
  </>;
}
