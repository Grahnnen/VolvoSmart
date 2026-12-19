import type { Opening } from '../types';
import { batteryHealth, formatReading, formatRelative, signalLabel } from '../utils/format';
import { Priority, type VehicleFeature } from './types';

const inside = (value: string) => (value === '–' ? 'No temperature' : `${value}° inside`);

export const heaterFeature: VehicleFeature = {
  id: 'heater',
  quick: ({ snapshot, heater }) => ({
    id: 'heater',
    icon: 'flame',
    label: 'Heater',
    value: heater.view.tone === 'pending' ? '…' : snapshot.heater.state === 'running' ? 'On' :
      snapshot.heater.state === 'off' ? 'Off' : 'Unknown',
    tone: snapshot.heater.state === 'running' ? 'active' : 'default',
    href: '#/climate',
  }),
  status: ({ snapshot, heater, online }) => {
    if (!online) return null;
    if (snapshot.heater.state === 'unknown') return {
      priority: Priority.running, headline: 'Heater status unknown',
      detail: 'Check the original timer in the car.', tone: 'idle',
    };
    const { view, elapsed } = heater;
    if (view.tone === 'pending') {
      return {
        priority: Priority.commandRunning,
        headline: view.title === 'Starting' ? 'Starting heater' : 'Stopping heater',
        detail: view.detail,
        tone: 'pending',
      };
    }
    if (snapshot.heater.state === 'fault') {
      return { priority: Priority.fault, headline: 'Heater fault', detail: view.detail, tone: 'alert' };
    }
    if (snapshot.heater.state === 'running') {
      const temp = inside(formatReading(snapshot.interiorTemperature));
      return {
        priority: Priority.running,
        headline: 'Heater on',
        detail: `${elapsed ? `Running for ${elapsed} min` : 'Just started'} · ${temp}`,
        tone: 'active',
      };
    }
    return null;
  },
};

export const interiorFeature: VehicleFeature = {
  id: 'interior',
  quick: ({ snapshot }) => {
    const v = formatReading(snapshot.interiorTemperature);
    return { id: 'interior', icon: 'thermometer', label: 'Inside', value: v === '–' ? '–' : `${v}°`, href: '#/climate' };
  },
};

const openingName: Record<Opening, string> = {
  frontLeft: "Driver's door",
  frontRight: 'Passenger door',
  rearLeft: 'Rear left door',
  rearRight: 'Rear right door',
  tailgate: 'Tailgate',
  bonnet: 'Bonnet',
};

const openOpenings = (ctx: Parameters<NonNullable<VehicleFeature['pose']>>[0]): Opening[] =>
  Object.entries(ctx.snapshot.body?.openings ?? {})
    .filter(([, open]) => open)
    .map(([id]) => id as Opening);

/** Locks and doors. Appears only once a locking / door-sense module reports body state. */
export const bodyFeature: VehicleFeature = {
  id: 'body',
  quick: ({ snapshot }) => {
    const body = snapshot.body;
    if (!body) return null;
    const unlocked = body.locks === 'unlocked';
    return {
      id: 'locks',
      icon: unlocked ? 'unlock' : 'lock',
      label: 'Locks',
      value: body.locks === 'unknown' ? '–' : unlocked ? 'Unlocked' : 'Locked',
      tone: unlocked ? 'warn' : 'default',
      href: '#/vehicle',
    };
  },
  status: (ctx) => {
    const body = ctx.snapshot.body;
    if (!body || !ctx.online) return null;
    const open = openOpenings(ctx);
    if (open.length > 0) {
      return {
        priority: Priority.openings,
        headline: open.length === 1 ? `${openingName[open[0]]} open` : `${open.length} doors open`,
        detail: open.length === 1 ? 'Reported by the door sensor' : open.map((o) => openingName[o]).join(', '),
        tone: 'alert',
      };
    }
    if (body.locks === 'unlocked') {
      return { priority: Priority.unlocked, headline: 'Unlocked', detail: 'All doors closed', tone: 'alert' };
    }
    return null;
  },
  pose: (ctx) => {
    const open = openOpenings(ctx);
    return { open: Object.fromEntries(open.map((o) => [o, 1])), highlight: open };
  },
};

export const batteryFeature: VehicleFeature = {
  id: 'battery',
  quick: ({ snapshot }) => ({
    id: 'battery',
    icon: 'battery',
    label: 'Battery',
    value: `${formatReading(snapshot.batteryVoltage, 1)} V`,
    tone: batteryHealth(snapshot.batteryVoltage.value).tone === 'low' ? 'warn' : 'default',
    href: '#/vehicle',
  }),
  status: ({ snapshot, online }) => {
    const health = batteryHealth(snapshot.batteryVoltage.value);
    if (!online || health.tone !== 'low') return null;
    return {
      priority: Priority.lowBattery,
      headline: 'Battery low',
      detail: `${formatReading(snapshot.batteryVoltage, 2)} V · start the engine soon`,
      tone: 'alert',
    };
  },
};

export const connectionFeature: VehicleFeature = {
  id: 'connection',
  quick: ({ snapshot, online }) => ({
    id: 'signal',
    icon: 'signal',
    label: 'Signal',
    value: online
      ? (snapshot.connectivity.network ?? signalLabel(snapshot.connectivity.signalDbm))
      : snapshot.connectivity.status === 'sleeping'
        ? 'Asleep'
        : 'Offline',
    tone: online || snapshot.connectivity.status === 'sleeping' ? 'default' : 'warn',
    href: '#/vehicle',
  }),
  status: ({ snapshot, online }) => {
    if (online) return null;
    const lastContact = formatRelative(snapshot.connectivity.lastSeen, Date.now()).toLowerCase();
    if (snapshot.connectivity.status === 'sleeping') {
      return {
        priority: Priority.offline,
        headline: 'Asleep',
        detail: `Saving the battery · wakes with the ignition and checks in every 12 h · last contact ${lastContact}`,
        tone: 'offline',
      };
    }
    return { priority: Priority.offline, headline: 'Offline', detail: `Last contact ${lastContact}`, tone: 'offline' };
  },
};

/** Always present, lowest priority: what the car is doing when nothing else is going on. */
export const parkedFeature: VehicleFeature = {
  id: 'parked',
  status: ({ snapshot }) => ({
    priority: Priority.parked,
    headline: snapshot.ignition === 'on' ? 'Ignition on' : snapshot.ignition === 'accessory' ? 'Accessory mode' : 'Parked',
    detail: `${inside(formatReading(snapshot.interiorTemperature))} · heater off`,
    tone: 'idle',
  }),
};
