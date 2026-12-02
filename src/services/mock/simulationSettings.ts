/** Developer toggles for the mock simulator, persisted in localStorage. */
export interface SimulationSettings {
  /** In-car gateway stops reporting (vehicle offline). */
  vehicleOffline: boolean;
  /** API requests fail (backend unreachable). */
  apiUnavailable: boolean;
  /** Gateway acknowledges, but the heater never confirms (e.g. fault). */
  heaterFailsToStart: boolean;
  /** Pretend a locking / door-sense module is installed (previews future features). */
  bodyModule: boolean;
  /** With the body module: the car reports it is unlocked. */
  unlocked: boolean;
  /** With the body module: the driver's door is open. */
  driverDoorOpen: boolean;
  /** With the body module: the tailgate is open. */
  tailgateOpen: boolean;
}

const KEY = 'volvosmart.simulation';

export const defaultSimulation: SimulationSettings = {
  vehicleOffline: false,
  apiUnavailable: false,
  heaterFailsToStart: false,
  bodyModule: false,
  unlocked: false,
  driverDoorOpen: false,
  tailgateOpen: false,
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
