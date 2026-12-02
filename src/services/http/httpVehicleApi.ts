import type { CommandRecord, CommandRequest, Device, VehicleSnapshot } from '../../types';
import { ApiError, type VehicleApi, type VehicleEvent } from '../api';

/**
 * Client for the future ASP.NET Core Web API. Not used by default.
 *
 * Expected endpoints (to be implemented in the backend):
 *   GET  /api/vehicles/{id}            -> VehicleSnapshot
 *   GET  /api/vehicles/{id}/devices    -> Device[]
 *   POST /api/vehicles/{id}/commands   -> CommandRecord   (body: CommandRequest)
 *   GET  /api/commands/{commandId}     -> CommandRecord
 *
 * Real-time updates are polled for now; replace `subscribe` with a SignalR
 * connection or EventSource once the backend exposes one.
 * Authentication: every request carries a bearer token from `getToken`.
 */
export class HttpVehicleApi implements VehicleApi {
  readonly label = 'VolvoSmart API';
  private readonly baseUrl: string;
  private readonly vehicleId: string;
  private readonly getToken: () => string | null;
  private readonly pollMs: number;
  private readonly watched = new Set<string>();

  constructor(baseUrl: string, vehicleId: string, getToken: () => string | null = () => null, pollMs = 5_000) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.vehicleId = vehicleId;
    this.getToken = getToken;
    this.pollMs = pollMs;
  }

  getSnapshot() {
    return this.request<VehicleSnapshot>(`/api/vehicles/${this.vehicleId}`);
  }

  getDevices() {
    return this.request<Device[]>(`/api/vehicles/${this.vehicleId}/devices`);
  }

  async sendCommand(body: CommandRequest) {
    const cmd = await this.request<CommandRecord>(`/api/vehicles/${this.vehicleId}/commands`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    this.watched.add(cmd.id);
    return cmd;
  }

  getCommand(id: string) {
    return this.request<CommandRecord>(`/api/commands/${id}`);
  }

  subscribe(listener: (e: VehicleEvent) => void) {
    const poll = async () => {
      try {
        listener({ type: 'snapshot', snapshot: await this.getSnapshot() });
        for (const id of [...this.watched]) {
          const command = await this.getCommand(id);
          listener({ type: 'command', command });
          if (!['pending', 'sent', 'acknowledged'].includes(command.status)) this.watched.delete(id);
        }
      } catch {
        /* connectivity problems surface through explicit refreshes */
      }
    };
    const timer = setInterval(poll, this.pollMs);
    return () => clearInterval(timer);
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = this.getToken();
    let res: Response;
    try {
      res = await fetch(this.baseUrl + path, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...init.headers,
        },
      });
    } catch {
      throw new ApiError('VolvoSmart service is unreachable');
    }
    if (!res.ok) throw new ApiError(`Request failed (${res.status})`, res.status);
    return (await res.json()) as T;
  }
}
