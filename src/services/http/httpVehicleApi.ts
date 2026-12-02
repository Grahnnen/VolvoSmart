import type { CommandRecord, CommandRequest, Device, VehicleSnapshot } from '../../types';
import type { VehicleApi, VehicleEvent } from '../api';
import { apiRequest } from './request';

/**
 * Client for the VolvoSmart server (backend/VolvoSmart.Api).
 *
 * Endpoints:
 *   GET  /api/vehicles/{id}            -> VehicleSnapshot
 *   GET  /api/vehicles/{id}/devices    -> Device[]
 *   POST /api/vehicles/{id}/commands   -> CommandRecord   (body: CommandRequest)
 *   GET  /api/commands/{commandId}     -> CommandRecord
 *   GET  /api/vehicles/{id}/events     -> Server-Sent Events stream of VehicleEvent
 *
 * Authentication is a secure, HttpOnly session cookie set by /api/auth/login,
 * so the app never handles a token itself.
 */
export class HttpVehicleApi implements VehicleApi {
  readonly label: string;
  private readonly baseUrl: string;
  private readonly vehicleId: string;

  constructor(baseUrl: string, vehicleId: string, label = 'VolvoSmart server') {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.vehicleId = encodeURIComponent(vehicleId);
    this.label = label;
  }

  getSnapshot() {
    return apiRequest<VehicleSnapshot>(this.baseUrl, `/api/vehicles/${this.vehicleId}`);
  }

  getDevices() {
    return apiRequest<Device[]>(this.baseUrl, `/api/vehicles/${this.vehicleId}/devices`);
  }

  sendCommand(body: CommandRequest) {
    return apiRequest<CommandRecord>(this.baseUrl, `/api/vehicles/${this.vehicleId}/commands`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  getCommand(id: string) {
    return apiRequest<CommandRecord>(this.baseUrl, `/api/commands/${encodeURIComponent(id)}`);
  }

  /** Live updates over Server-Sent Events. The browser reconnects by itself after network drops. */
  subscribe(listener: (e: VehicleEvent) => void) {
    let source: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let closed = false;

    const open = () => {
      source = new EventSource(`${this.baseUrl}/api/vehicles/${this.vehicleId}/events`, { withCredentials: true });
      source.onmessage = (msg) => {
        try {
          listener(JSON.parse(msg.data) as VehicleEvent);
        } catch {
          /* ignore malformed event */
        }
      };
      source.onerror = () => {
        // A CLOSED stream (e.g. after a 401 or server restart) is not retried by the browser.
        if (source?.readyState === EventSource.CLOSED && !closed) {
          source = null;
          retry = setTimeout(open, 5_000);
        }
      };
    };
    open();

    return () => {
      closed = true;
      if (retry) clearTimeout(retry);
      source?.close();
    };
  }
}
