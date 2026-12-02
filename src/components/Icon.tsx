import type { SVGProps } from 'react';

/** Thin-line icon set (1.5px stroke, 24px grid). */
const paths = {
  home: 'M3.5 10.5 12 4l8.5 6.5M6 9v10.5h4.5V15h3v4.5H18V9',
  climate:
    'M12 3v18M5.6 6.6l12.8 10.8M5.6 17.4 18.4 6.6M12 3l-2 2m2-2 2 2m-2 16-2-2m2 2 2-2',
  car: 'M4 15.5V12l1.8-4.6A2 2 0 0 1 7.7 6h8.6a2 2 0 0 1 1.9 1.4L20 12v3.5M4 15.5h16M4 15.5V18h2.5v-2.5M17.5 15.5V18H20v-2.5M4.5 12h15M7 13.75h1.5M15.5 13.75H17',
  devices:
    'M8 8h8v8H8zM10 4v4M14 4v4M10 16v4M14 16v4M4 10h4M4 14h4M16 10h4M16 14h4',
  settings:
    'M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4',
  flame:
    'M12 21c3.6 0 6-2.4 6-5.7 0-3.3-2.4-5.3-3.6-7.8-.4 1.6-1.2 2.6-2.4 3.2C12 7.5 10.8 5 9 3.5c.2 3-1.6 4.8-2.6 6.4C5.6 11.3 6 13 6 15.3 6 18.6 8.4 21 12 21Z',
  thermometer: 'M10 14.5V5a2 2 0 1 1 4 0v9.5a4 4 0 1 1-4 0ZM12 9v8',
  battery: 'M3.5 8h15v8h-15zM18.5 10.5h2v3h-2M7 12h3M8.5 10.5v3M13 12h3',
  key: 'M14.5 9.5a4 4 0 1 0-3.2 3.9L13 15h2v2h2v2.5h3V17l-5.9-5.9c.2-.5.4-1 .4-1.6ZM8.5 9h.01',
  signal: 'M5 18v-2M9.5 18v-5M14 18v-8M18.5 18V6',
  pin: 'M12 21s6.5-5.8 6.5-11A6.5 6.5 0 0 0 5.5 10c0 5.2 6.5 11 6.5 11Zm0-8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
  calendar: 'M4.5 6h15v14h-15zM4.5 10h15M8.5 3.5v4M15.5 3.5v4',
  gateway: 'M5 9.5h14v9H5zM8.5 9.5 7 4.5M15.5 9.5 17 4.5M8 14h.01M11 14h5',
  relay: 'M3 12h4M17 12h4M7 12l9-4.5M5 17h14M5 7h3',
  gps: 'M12 3v3M12 18v3M3 12h3M18 12h3M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0-3a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  chevron: 'm9.5 6 6 6-6 6',
  refresh: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4',
  alert: 'M12 4 2.8 19.5h18.4L12 4Zm0 6v4.5m0 2.5h.01',
  cloudOff: 'M3 3l18 18M8 8a5 5 0 0 0-1.5 9.5h10M12.2 6.2A5 5 0 0 1 17 10a3.8 3.8 0 0 1 3 5.5',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-10v5.5M12 8h.01',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  lock: 'M7.5 11V8a4.5 4.5 0 0 1 9 0v3M5.5 11h13v9.5h-13zM12 14.5v2.5',
  close: 'M6 6l12 12M18 6 6 18',
  stop: 'M8 8h8v8H8z',
  unlock: 'M7.5 11V8a4.5 4.5 0 0 1 8.6-1.9M5.5 11h13v9.5h-13zM12 14.5v2.5',
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 22, ...rest }: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <path d={paths[name]} />
    </svg>
  );
}
