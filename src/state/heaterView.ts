import type { CommandRecord, HeaterState } from '../types';
import { isCommandActive } from '../types';

/**
 * Pure presentation logic for the heater: combines confirmed heater
 * feedback with the in-flight command, without ever claiming the heater
 * runs because a command was sent.
 */
export type HeaterTone = 'idle' | 'active' | 'pending' | 'warning' | 'muted';

export interface HeaterView {
  title: string;
  detail: string;
  tone: HeaterTone;
  canStart: boolean;
  canStop: boolean;
}

const commandStep: Record<string, string> = {
  pending: 'Sending command…',
  sent: 'Command sent · Waiting for vehicle',
  acknowledged: 'Acknowledged by vehicle · Awaiting heater feedback',
};

export function getHeaterView(heater: HeaterState | undefined, command: CommandRecord | null, vehicleOnline: boolean): HeaterView {
  const active = isCommandActive(command);

  if (!heater) {
    return { title: 'Unknown', detail: 'No data from vehicle', tone: 'muted', canStart: false, canStop: false };
  }

  if (active) {
    const starting = command.type === 'heater.start';
    return {
      title: starting ? 'Starting' : 'Stopping',
      detail: commandStep[command.status],
      tone: 'pending',
      canStart: false,
      canStop: false,
    };
  }

  if (!vehicleOnline) {
    return {
      title: heater.state === 'running' ? 'Running' : heater.state === 'off' ? 'Off' : 'Unknown',
      detail: 'Last known state · vehicle offline',
      tone: 'muted',
      canStart: false,
      canStop: false,
    };
  }

  const commandsAllowed = vehicleOnline;
  switch (heater.state) {
    case 'running':
      return {
        title: 'Running',
        detail: 'Confirmed by heater feedback',
        tone: 'active',
        canStart: false,
        canStop: commandsAllowed,
      };
    case 'fault':
      return {
        title: 'Fault',
        detail: heater.faultMessage ?? 'The heater reported a fault',
        tone: 'warning',
        canStart: commandsAllowed,
        canStop: commandsAllowed,
      };
    case 'off':
      return { title: 'Off', detail: 'Ready', tone: 'idle', canStart: commandsAllowed, canStop: false };
    default:
      return {
        title: 'Unknown',
        detail: 'Heater state not reported',
        tone: 'muted',
        canStart: commandsAllowed,
        canStop: commandsAllowed,
      };
  }
}

/** Minutes the heater has been running, from its own feedback; null when it is not running. */
export function runningMinutes(heater: HeaterState, now = Date.now()): number | null {
  if (heater.state !== 'running' || !heater.runningSince) return null;
  return Math.max(0, Math.floor((now - new Date(heater.runningSince).getTime()) / 60_000));
}
