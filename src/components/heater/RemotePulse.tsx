import { useRef, useState } from 'react';
import { useVehicle } from '../../state/VehicleProvider';
import { useNow } from '../../utils/useNow';
import { pulseRemote } from '../../services';

export function RemotePulse() {
  const { snapshot, refresh, error } = useVehicle();
  const [used, setUsed] = useState('');
  const [lockedUntil, setLockedUntil] = useState(0);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [result, setResult] = useState('');
  const now = useNow(500);
  if (!snapshot) return null;
  const { connectivity, bench, vehicle } = snapshot;
  const key = bench?.remoteTicket ?? '';
  const age = connectivity.lastSeen ? now - Date.parse(connectivity.lastSeen) : Infinity;
  const online = !error && connectivity.status === 'online' && age < 125000;
  const ready = !busy && online && bench?.armed && key.length === 32 && key !== used && now >= lockedUntil;
  const send = async () => {
    if (!ready || sending.current || document.visibilityState !== 'visible') return;
    sending.current = true;
    setUsed(key);
    setLockedUntil(Date.now() + 5000);
    setBusy(true);
    setResult('');
    try {
      await pulseRemote(vehicle.id, key);
      setResult('1-second pulse complete. Heater status unknown.');
    } catch {
      setResult('No confirmation. The heater may have switched. Check before pressing again.');
    } finally {
      sending.current = false;
      setBusy(false);
      void refresh();
    }
  };
  return <div style={{ width: '100%' }}>
    <p className="section__footnote">Only outdoors with the exhaust clear. Each press can start or stop the heater.</p>
    <button className="heater-cta" type="button" disabled={!ready} onClick={() => void send()}>
      {busy ? 'Sending pulse…' : !online ? 'Waiting for LTE' : ready ? 'Toggle heater · 1 s' :
        now < lockedUntil ? 'Wait ' + Math.ceil((lockedUntil - now) / 1000) + ' s' : 'Waiting for LilyGO…'}
    </button>
    <p className="section__footnote" role="status">{result}</p>
  </div>;
}
