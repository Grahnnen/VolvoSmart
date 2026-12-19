import { useState } from 'react';
import { ConfirmSheet } from '../components/ConfirmSheet';
import { ConnectivityBadge } from '../components/ConnectivityBadge';
import { List, ListRow, PageHeader, Section } from '../components/Layout';
import { pulseBenchRelay } from '../services';
import { useAuth } from '../state/AuthGate';
import { useVehicle } from '../state/VehicleProvider';
import { useNow } from '../utils/useNow';
import wiring from '../../hardware/banktest-rela.svg?url';
import { GpsSection } from './GpsSection';

export function WifiBenchPage() {
  const { snapshot, error, refresh, apiLabel } = useVehicle();
  const mqtt = apiLabel === 'LilyGO MQTT bench';
  const { logout } = useAuth();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const now = useNow(1000);
  if (!snapshot) return null;
  const { bench, connectivity, vehicle } = snapshot;
  const time = connectivity.lastSeen && new Date(connectivity.lastSeen);
  const online = !error && connectivity.status === 'online' && time && now - time.getTime() < 10000;
  const ready = online && bench?.armed && !busy;
  const pulse = async () => {
    setConfirm(false);
    if (!ready) return;
    setBusy(true);
    setResult('');
    try {
      await pulseBenchRelay(vehicle.id);
      setResult('The board started a pulse. Check the relay LED and listen for a click.');
    } catch (e) {
      setResult(e instanceof Error ? e.message : 'No response from the board.');
    } finally {
      await refresh();
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <PageHeader title={mqtt ? 'Relay test' : 'Wi-Fi bench'} subtitle={mqtt ? 'Raspberry Pi · MQTT · LilyGO' : 'VolvoSmart · LilyGO T-A7670E'}
        aside={<ConnectivityBadge status={online ? 'online' : 'offline'} />} />
      <Section title="Relay output" note="GPIO18">
        <p className="section__footnote">
          {online ? 'Leave the relay screw terminals empty. Press and release IO0 on the board to allow one pulse within 30 seconds.'
            : mqtt ? 'Waiting for LilyGO. Check USB power and your 2.4 GHz hotspot.'
            : 'Waiting for the board. If you disconnected USB, pair it again on the computer.'}
        </p>
        <button className="btn btn--primary btn--block" disabled={!ready} onClick={() => setConfirm(true)}>
          {busy ? 'Testing…' : ready ? 'Test relay · 0.5 s' : online ? 'Waiting for IO0' : 'Board offline'}
        </button>
        {result && <p className="section__footnote" role="status">{result}</p>}
      </Section>
      <Section title="Board" note="ESP32">
        <List>
          <ListRow icon="signal" label="Wi-Fi signal" value={online ? `${connectivity.signalDbm} dBm` : '—'} />
          <ListRow icon="devices" label="Uptime" value={online && bench ? `${bench.uptimeSeconds} s` : '—'} />
          <ListRow label="Last update" value={time ? time.toLocaleTimeString() : '—'} />
        </List>
      </Section>
      {mqtt ? <Section title="Heater" note="Unknown">
        <p className="section__footnote">No heater feedback. This test only checks the relay output.</p>
      </Section> : <GpsSection />}
      <Section title="Breadboard" note="170 points">
        <a href={wiring} target="_blank" rel="noreferrer">
          <img src={wiring} alt="USB relay wiring diagram. Open to enlarge." style={{ width: '100%', borderRadius: 8 }} />
        </a>
        <p className="section__footnote">Unplug USB before wiring. Open the diagram to zoom in.</p>
      </Section>
      <button className="btn btn--secondary btn--block" onClick={() => void logout()}>Sign out</button>
      <ConfirmSheet open={confirm && !!ready} title="Pulse GPIO18?" confirmLabel="Send one pulse"
        onCancel={() => setConfirm(false)} onConfirm={() => void pulse()}>
        <p>Use USB power only. Disconnect the car and all loads before testing.</p>
      </ConfirmSheet>
    </div>
  );
}
