/** Developer toggles for the mock simulator, persisted in localStorage. */
export interface SimulationSettings {
  /** In-car gateway stops reporting (vehicle offline). */
  vehicleOffline: boolean;
  /** API requests fail (backend unreachable). */
  apiUnavailable: boolean;
  /** Gateway acknowledges, but the heater never confirms (e.g. fault). */
  heaterFailsToStart: boolean;
}

const KEY = 'volvosmart.simulation';

export const defaultSimulation: SimulationSettings = {
  vehicleOffline: false,
  apiUnavailable: false,
  heaterFailsToStart: false,
};

export function loadSimulation(): SimulationSettings {
  try {
    return { ...defaultSimulation, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return { ...defaultSimulation };
  }
}

export function saveSimulation(s: SimulationSettings) {
  localStorage.setItem(KEY, JSON.stringify(s));
}
