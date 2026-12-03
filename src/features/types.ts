import type { CarPose } from '../components/car/model945';
import type { HeaterFlow } from '../components/heater/useHeaterFlow';
import type { IconName } from '../components/Icon';
import type { VehicleSnapshot } from '../types';

/**
 * A vehicle feature (heater, locks and doors, battery…) describes how it shows
 * up on Home. Adding a feature – say keyless locking – means writing one of
 * these and listing it in features/index.ts; Home itself does not change.
 *
 * Features only describe what the car REPORTS. Commands go through
 * VehicleProvider.sendCommand and never change state by themselves.
 */
export interface FeatureContext {
  snapshot: VehicleSnapshot;
  online: boolean;
  heater: HeaterFlow;
}

export type QuickTone = 'default' | 'active' | 'warn';

/** One figure in the row on Home: label, a short value, and where tapping it leads. */
export interface QuickItem {
  id: string;
  icon: IconName;
  label: string;
  value: string;
  tone?: QuickTone;
  href: string;
}

export type StatusTone = 'idle' | 'active' | 'pending' | 'alert' | 'offline';

/** A candidate for the one status sentence on Home. The highest priority wins. */
export interface StatusLine {
  priority: number;
  headline: string;
  detail: string;
  tone: StatusTone;
}

/** Suggested priorities, so features agree on what matters most. */
export const Priority = {
  offline: 100,
  commandRunning: 80,
  fault: 70,
  openings: 60,
  running: 50,
  lowBattery: 40,
  unlocked: 20,
  parked: 0,
} as const;

export interface VehicleFeature {
  id: string;
  /** Quick button, or null when the car does not report this feature. */
  quick?(ctx: FeatureContext): QuickItem | null;
  status?(ctx: FeatureContext): StatusLine | null;
  /** How the feature changes the 3D car: open doors, highlighted parts. */
  pose?(ctx: FeatureContext): Partial<CarPose> | null;
}
