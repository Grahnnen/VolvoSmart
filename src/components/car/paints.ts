import type { RGB } from './renderCar';

/** Paint presets for the 3D car. Generic names – pick the one closest to your car. */
export const paints: { id: string; name: string; rgb: RGB }[] = [
  { id: 'red', name: 'Red', rgb: [148, 26, 30] },
  { id: 'silver', name: 'Silver metallic', rgb: [168, 172, 177] },
  { id: 'graphite', name: 'Graphite', rgb: [84, 88, 94] },
  { id: 'black', name: 'Black', rgb: [30, 31, 33] },
  { id: 'white', name: 'White', rgb: [220, 220, 215] },
  { id: 'midnight', name: 'Midnight blue', rgb: [36, 52, 84] },
  { id: 'forest', name: 'Forest green', rgb: [40, 64, 52] },
  { id: 'burgundy', name: 'Burgundy', rgb: [100, 30, 38] },
  { id: 'beige', name: 'Sand beige', rgb: [176, 160, 132] },
];

export const DEFAULT_PAINT = 'red';

export const paintById = (id: string) => paints.find((p) => p.id === id) ?? paints[0];
