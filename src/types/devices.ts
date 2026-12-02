/**
 * Hardware modules installed in the vehicle.
 * New module types are added by extending DeviceKind and registering
 * presentation details in src/components/deviceCatalog.tsx.
 */
export type DeviceKind =
  | 'gateway'
  | 'temperature-sensor'
  | 'battery-monitor'
  | 'relay-controller'
  | 'gps'
  | 'ignition-sense';

export type DeviceStatus = 'online' | 'offline' | 'fault' | 'not-installed';

export interface Device {
  id: string;
  kind: DeviceKind;
  name: string;
  status: DeviceStatus;
  /** Where/how it is fitted – documents the reversible installation. */
  installation?: string;
  hardware?: string;
  firmware?: string;
  lastSeen: string | null;
  /** Free-form key/values shown in the device detail. */
  details?: Record<string, string>;
}
