import type { IgnitionState } from '../types';

export const ignitionLabel: Record<IgnitionState, string> = {
  off: 'Off',
  accessory: 'Accessory',
  on: 'On',
  unknown: 'Unknown',
};
