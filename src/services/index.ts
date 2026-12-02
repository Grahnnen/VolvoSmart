import type { VehicleApi } from './api';
import { AuthApi } from './http/authApi';
import { HttpVehicleApi } from './http/httpVehicleApi';
import { MockVehicleApi } from './mock/mockVehicleApi';

export * from './api';
export { MockVehicleApi };
export type { Session } from './http/authApi';

/** "http" talks to the VolvoSmart server (with sign-in); "mock" runs the in-browser simulator. */
export const apiMode: 'mock' | 'http' = import.meta.env.VITE_API_MODE === 'http' ? 'http' : 'mock';

/** Empty means the same origin as the app, which is how the server hosts it. */
const baseUrl = import.meta.env.VITE_API_BASE_URL ?? '';

export const authApi = new AuthApi(baseUrl);

export function createHttpVehicleApi(vehicleId: string, label: string): VehicleApi {
  return new HttpVehicleApi(baseUrl, vehicleId, label);
}

export function createMockVehicleApi(): VehicleApi {
  return new MockVehicleApi();
}
