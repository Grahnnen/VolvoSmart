/**
 * Domain types shared by the UI and the API layer.
 * These mirror the DTOs the future ASP.NET Core Web API is expected to return.
 * Timestamps are ISO-8601 strings (UTC), as System.Text.Json serialises DateTimeOffset.
 */

export type ConnectivityStatus = 'online' | 'offline' | 'unknown';

export interface Connectivity {
  status: ConnectivityStatus;
  /** Last time the backend heard from the in-car gateway. */
  lastSeen: string | null;
  network?: 'LTE' | '3G' | '2G' | 'none';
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
  accuracyMeters: number;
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

export interface VehicleSnapshot {
  vehicle: VehicleInfo;
  connectivity: Connectivity;
  heater: HeaterState;
  ignition: IgnitionState;
  interiorTemperature: Reading;
  /** Future sensor – null until hardware exists. */
  exteriorTemperature: Reading | null;
  batteryVoltage: Reading;
  /** Future GPS module – null until hardware exists. */
  position: GeoPosition | null;
}
