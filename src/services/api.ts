import type { CommandRecord, CommandRequest, Device, VehicleSnapshot } from '../types';

/**
 * Real-time events pushed from the backend.
 * In production this will most likely be a SignalR hub or Server-Sent Events
 * fed by the backend's MQTT subscription – the browser never speaks MQTT.
 */
export type VehicleEvent =
  | { type: 'snapshot'; snapshot: VehicleSnapshot }
  | { type: 'command'; command: CommandRecord }
  | { type: 'devices'; devices: Device[] };

export type Unsubscribe = () => void;

/**
 * The single contract between UI and backend.
 * Components never import an implementation directly; they go through
 * the VehicleProvider (src/state) which receives an instance of this.
 */
export interface VehicleApi {
  /** Identifies the implementation in the UI (e.g. "Mock simulator"). */
  readonly label: string;
  getSnapshot(): Promise<VehicleSnapshot>;
  getDevices(): Promise<Device[]>;
  sendCommand(request: CommandRequest): Promise<CommandRecord>;
  getCommand(id: string): Promise<CommandRecord>;
  subscribe(listener: (event: VehicleEvent) => void): Unsubscribe;
}

export class ApiError extends Error {
  readonly status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}
