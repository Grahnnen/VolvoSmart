import type { DeviceKind, DeviceStatus } from '../types';
import type { IconName } from './Icon';
import type { StatusTone } from './StatusDot';

/**
 * Presentation registry for hardware modules.
 * To support a new module: add its kind to DeviceKind and one entry here.
 */
export const deviceCatalog: Record<DeviceKind, { icon: IconName; label: string }> = {
  gateway: { icon: 'gateway', label: 'Gateway' },
  'temperature-sensor': { icon: 'thermometer', label: 'Sensor' },
  'battery-monitor': { icon: 'battery', label: 'Monitor' },
  'relay-controller': { icon: 'relay', label: 'Actuator' },
  gps: { icon: 'gps', label: 'Positioning' },
  'ignition-sense': { icon: 'key', label: 'Input' },
};

export const deviceStatusView: Record<DeviceStatus, { label: string; tone: StatusTone }> = {
  online: { label: 'Online', tone: 'ok' },
  offline: { label: 'Offline', tone: 'danger' },
  fault: { label: 'Fault', tone: 'warn' },
  'not-installed': { label: 'Not installed', tone: 'muted' },
};
