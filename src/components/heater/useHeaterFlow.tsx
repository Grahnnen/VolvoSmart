import { useEffect, useState } from 'react';
import { useVehicle } from '../../state/VehicleProvider';
import { getHeaterView, remainingMinutes } from '../../state/heaterView';
import type { CommandType } from '../../types';
import { useNow } from '../../utils/useNow';
import { ConfirmSheet } from '../ConfirmSheet';

/**
 * Everything a heater control needs: derived view state, a confirmed
 * request flow and the confirmation sheets. Used by the big heater dial
 * and by the Home shortcut so both behave identically.
 */
export function useHeaterFlow() {
  const { snapshot, heaterCommand, sendHeaterCommand, dismissCommand } = useVehicle();
  const [confirm, setConfirm] = useState<CommandType | null>(null);
  const now = useNow(10_000);

  const heater = snapshot?.heater;
  const online = snapshot?.connectivity.status === 'online';
  const view = getHeaterView(heater, heaterCommand, online);
  const remaining = heater ? remainingMinutes(heater, now) : null;

  // A confirmed command clears itself; failures stay until dismissed.
  useEffect(() => {
    if (heaterCommand?.status !== 'completed') return;
    const t = setTimeout(dismissCommand, 6_000);
    return () => clearTimeout(t);
  }, [heaterCommand, dismissCommand]);

  const close = () => setConfirm(null);
  const run = () => {
    if (confirm) void sendHeaterCommand(confirm);
    close();
  };

  /** Asks for confirmation of start or stop, whichever is currently possible. */
  const toggle = () => {
    if (view.canStop) setConfirm('heater.stop');
    else if (view.canStart) setConfirm('heater.start');
  };

  const sheets = (
    <>
      <ConfirmSheet
        open={confirm === 'heater.start'}
        title="Start parking heater?"
        confirmLabel="Start heater"
        onConfirm={run}
        onCancel={close}
      >
        <p>
          The heater will run for <strong>{heater?.runTimeMinutes ?? 30} minutes</strong> and then stop automatically.
        </p>
        <p className="muted">Only use the heater with the vehicle parked outdoors or in a well-ventilated area.</p>
      </ConfirmSheet>
      <ConfirmSheet
        open={confirm === 'heater.stop'}
        title="Stop parking heater?"
        confirmLabel="Stop heater"
        tone="neutral"
        onConfirm={run}
        onCancel={close}
      >
        <p>The heater will run its normal cool-down cycle before switching off.</p>
      </ConfirmSheet>
    </>
  );

  return {
    view,
    remaining,
    online,
    snapshot,
    command: heaterCommand,
    dismissCommand,
    requestStart: () => setConfirm('heater.start'),
    requestStop: () => setConfirm('heater.stop'),
    toggle,
    sheets,
  };
}
