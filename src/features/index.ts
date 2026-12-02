import type { CarPose } from '../components/car/model945';
import { batteryFeature, bodyFeature, connectionFeature, heaterFeature, interiorFeature, parkedFeature } from './features';
import type { FeatureContext, QuickItem, StatusLine } from './types';

export type { FeatureContext, QuickItem, StatusLine } from './types';

/**
 * Every feature, in the order its quick button appears on Home.
 * To add one (e.g. remote engine start): write a VehicleFeature and list it here.
 */
export const features = [heaterFeature, interiorFeature, bodyFeature, batteryFeature, connectionFeature, parkedFeature];

export function quickItems(ctx: FeatureContext): QuickItem[] {
  return features.map((f) => f.quick?.(ctx) ?? null).filter((q): q is QuickItem => q !== null);
}

/** The single most important thing to say about the car right now. */
export function currentStatus(ctx: FeatureContext): StatusLine {
  return features
    .map((f) => f.status?.(ctx) ?? null)
    .filter((s): s is StatusLine => s !== null)
    .reduce((best, s) => (s.priority > best.priority ? s : best));
}

/** Combined pose for the 3D car from every feature. */
export function carPose(ctx: FeatureContext): CarPose {
  const pose: CarPose = { open: {}, highlight: [] };
  for (const f of features) {
    const p = f.pose?.(ctx);
    if (!p) continue;
    Object.assign(pose.open, p.open);
    pose.highlight.push(...(p.highlight ?? []));
  }
  return pose;
}
