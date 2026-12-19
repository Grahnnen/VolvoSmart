/**
 * Domain types shared by the UI and the API layer.
 * These mirror the DTOs the future ASP.NET Core Web API is expected to return.
 * Timestamps are ISO-8601 strings (UTC), as System.Text.Json serialises DateTimeOffset.
 */

/** 'sleeping': the gateway is in deep sleep to save the battery. It wakes on ignition and checks in every 12 h. */
export type ConnectivityStatus = 'online' | 'offline' | 'sleeping' | 'unknown';

export interface Connectivity {
  status: ConnectivityStatus;
  /** Last time the backend heard from the in-car gateway. */
  lastSeen: string | null;
  network?: 'LTE' | '3G' | '2G' | 'Wi-Fi' | 'none';
  /** Received signal strength, dBm. */
  signalDbm?: number | null;
}

/** A single sensor value. `value === null` means no reading is available. */
export interface Reading {
  value: number | null;
  unit: string;
  updatedAt: string | null;
}

/**
 * Heater state is ONLY derived from real feedback from the vehicle
 * (e.g. heater status line / relay sense input). Sending a command never
 * changes this by itself.
 */
export type HeaterRunState = 'off' | 'running' | 'fault' | 'unknown';

export interface HeaterState {
  state: HeaterRunState;
  /** When the heater was last confirmed running. */
  runningSince: string | null;
  /** Configured run time for a start command, minutes. */
  runTimeMinutes: number;
  faultMessage?: string;
}

export type IgnitionState = 'off' | 'accessory' | 'on' | 'unknown';

export interface GeoPosition {
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  updatedAt: string;
}

export interface VehicleInfo {
  id: string;
  name: string;
  model: string;
  modelYear: number;
  /** Registration number, e.g. "ABC 123". */
  registration: string | null;
}

/** Everything on the car that can open. Left is the driver's side (Swedish car). */
export type Opening = 'frontLeft' | 'frontRight' | 'rearLeft' | 'rearRight' | 'tailgate' | 'bonnet';

export type LockState = 'locked' | 'unlocked' | 'unknown';

/**
 * Body state from a future central-locking / door-sense module.
 * Like the heater, it only ever reflects what the car reports (door switches,
 * lock motor feedback), never what the app asked for.
 */
export interface BodyState {
  locks: LockState;
  /** true = open. Openings the module cannot sense are left out. */
  openings: Partial<Record<Opening, boolean>>;
  updatedAt: string | null;
}

export interface VehicleSnapshot {
  bench?: {
    remoteTicket?: string | null;
    uptimeSeconds: number;
    armed: boolean;
    gps?: {
      state: 'starting' | 'searching' | 'fixed' | 'invalid' | 'unavailable';
      satellites: number | null;
      hdop: number | null;
      sky?: {
        updatedAt: string;
        satellites: { constellation: string; id: number; cno: number | null }[];
      } | null;
    } | null;
  };
  vehicle: VehicleInfo;
  connectivity: Connectivity;
  heater: HeaterState;
  ignition: IgnitionState;
  interiorTemperature: Reading;
  /** Future sensor – null until hardware exists. */
  exteriorTemperature: Reading | null;
  batteryVoltage: Reading;
  /** Null unless a current fix is available. */
  position: GeoPosition | null;
  /** Future locking / door-sense module – null or missing until hardware exists. */
  body?: BodyState | null;
}
