import type { VehicleApi } from './api';
import { HttpVehicleApi } from './http/httpVehicleApi';
import { MockVehicleApi } from './mock/mockVehicleApi';

export * from './api';
export { MockVehicleApi };

/** Chooses the API implementation from VITE_API_MODE (default: mock). */
export function createVehicleApi(): VehicleApi {
  if (import.meta.env.VITE_API_MODE === 'http') {
    return new HttpVehicleApi(import.meta.env.VITE_API_BASE_URL ?? '', 'v945-001');
  }
  return new MockVehicleApi();
}
