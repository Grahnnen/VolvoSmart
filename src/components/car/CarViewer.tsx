import { Fragment, useEffect, useId, useMemo, useRef, useState, type PointerEvent } from 'react';
import { car945, shutPose, type CarPose } from './model945';
import { PLATE_BOX, renderCar, type RGB } from './renderCar';
import type { Opening } from '../../types';

export type CarMode = 'idle' | 'heating' | 'pending' | 'offline';

const WIDTH = 360;
const HEIGHT = 250;
const SCALE = 64;
const CENTER_Y = 0.43;
const PITCH = 0.24;
const START_YAW = -0.62; // three-quarter front view
const GLASS: Record<CarMode, RGB> = {
  idle: [22, 26, 31],
  offline: [22, 26, 31],
  pending: [28, 36, 46],
  heating: [92, 52, 28],
};
const ACCENT: RGB = [214, 140, 84];
/** Rime on the glass of a cold, parked car. */
const FROST: RGB = [176, 192, 208];
const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)) as RGB;

/** How frosted the windows look: none at 8 °C and above, full at 0 °C and below. */
export const frostAt = (celsius: number | null | undefined) =>
  celsius == null ? 0 : Math.min(1, Math.max(0, (8 - celsius) / 8));
const SWING_MS = 750;

/** Eases the opening amounts towards the target pose, so doors swing instead of jumping. */
function useAnimatedPose(target: CarPose): CarPose {
  const [open, setOpen] = useState(target.open);
  const current = useRef(target.open);

  useEffect(() => {
    const from = { ...current.current };
    const ids = new Set([...Object.keys(from), ...Object.keys(target.open)]) as Set<Opening>;
    const start = performance.now();
    let frame = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / SWING_MS);
      const e = 1 - Math.pow(1 - k, 3);
      const next: CarPose['open'] = {};
      ids.forEach((id) => {
        const v = (from[id] ?? 0) + ((target.open[id] ?? 0) - (from[id] ?? 0)) * e;
        if (v > 0.001) next[id] = v;
      });
      current.current = next;
      setOpen(next);
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
    // Restart only when the target amounts change.
  }, [JSON.stringify(target.open)]);

  return useMemo(() => ({ open, highlight: target.highlight }), [open, target.highlight]);
}

/** Swedish number plate drawn in plate millimetres; the transform puts it onto the 3D plate. */
function NumberPlate({ transform, registration }: { transform: string; registration?: string | null }) {
  const { width: w, height: h } = PLATE_BOX;
  const text = registration?.trim().toUpperCase();
  return (
    <g transform={transform} aria-hidden="true" pointerEvents="none">
      <rect x="3" y="3" width={w - 6} height={h - 6} rx="10" fill="#e8e8e1" stroke="#1b1c1e" strokeWidth="6" />
      <rect x="6" y="6" width="50" height={h - 12} rx="6" fill="#2a4ea6" />
      <text x="31" y={h - 22} textAnchor="middle" fontSize="30" fontWeight="700" fill="#f3f3ee" fontFamily="Arial, sans-serif">
        S
      </text>
      {text && (
        <text
          x={56 + (w - 56) / 2}
          y={h / 2}
          dominantBaseline="central"
          textAnchor="middle"
          fontSize="80"
          fontWeight="700"
          fill="#151618"
          fontFamily="'DIN Alternate', 'Arial Narrow', Arial, sans-serif"
          textLength={Math.min(400, text.length * 62)}
          lengthAdjust="spacingAndGlyphs"
        >
          {text}
        </text>
      )}
    </g>
  );
}

/**
 * Interactive 3D overview of the car. Drag horizontally to rotate, double-tap to reset.
 * `frost` (0..1) frosts the windows while the car is cold and not being heated.
 */
export function CarViewer({
  paint,
  mode,
  label,
  registration,
  frost = 0,
  pose: targetPose = shutPose,
}: {
  paint: RGB;
  mode: CarMode;
  label: string;
  /** Shown on the number plates, e.g. "ABC 123". */
  registration?: string | null;
  frost?: number;
  /** Open doors and highlighted parts, as reported by the car. */
  pose?: CarPose;
}) {
  const pose = useAnimatedPose(targetPose);
  const [yaw, setYaw] = useState(START_YAW);
  const drag = useRef<{ x: number; t: number } | null>(null);
  const velocity = useRef(0);
  const frame = useRef(0);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const id = (name: string) => `${uid}-${name}`;
  const url = (name: string) => `url(#${id(name)})`;

  const car = useMemo(
    () =>
      renderCar(car945, {
        yaw,
        pitch: PITCH,
        paint,
        glass: mode === 'idle' || mode === 'offline' ? mix(GLASS[mode], FROST, frost * 0.8) : GLASS[mode],
        width: WIDTH,
        height: HEIGHT,
        scale: SCALE,
        centerY: CENTER_Y,
        pose,
        accent: ACCENT,
      }),
    [yaw, paint, mode, frost, pose],
  );

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const coast = () => {
    velocity.current *= 0.94;
    if (Math.abs(velocity.current) < 0.0004) return;
    setYaw((y) => y + velocity.current);
    frame.current = requestAnimationFrame(coast);
  };

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    cancelAnimationFrame(frame.current);
    drag.current = { x: e.clientX, t: e.timeStamp };
    velocity.current = 0;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x;
    const dt = Math.max(1, e.timeStamp - drag.current.t);
    const delta = dx * 0.011;
    velocity.current = (delta / dt) * 16;
    drag.current = { x: e.clientX, t: e.timeStamp };
    setYaw((y) => y + delta);
  };
  const onUp = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current && e.timeStamp - drag.current.t > 80) velocity.current = 0; // paused before release
    drag.current = null;
    frame.current = requestAnimationFrame(coast);
  };

  return (
    <div
      className={`car car--${mode}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onDoubleClick={() => setYaw(START_YAW)}
    >
      <div className="car__glow" aria-hidden="true" />
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={label}>
        <defs>
          <radialGradient id={id('floor')} cx="50%" cy="50%" r="50%">
            <stop offset="0" stopColor="#fff" stopOpacity="0.08" />
            <stop offset="0.55" stopColor="#fff" stopOpacity="0.025" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </radialGradient>
          <filter id={id('blur-lg')} x="-30%" y="-80%" width="160%" height="260%">
            <feGaussianBlur stdDeviation="9" />
          </filter>
          <filter id={id('blur-sm')} x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="2.2" />
          </filter>
          <linearGradient id={id('fade')} gradientUnits="userSpaceOnUse" x1="0" y1={car.floorY - 25} x2="0" y2={car.floorY + 50}>
            <stop offset="0" stopColor="#fff" stopOpacity="0.6" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <mask id={id('reflect')} maskUnits="userSpaceOnUse" x="0" y="0" width={WIDTH} height={HEIGHT}>
            <rect x="0" y="0" width={WIDTH} height={HEIGHT} fill={url('fade')} />
          </mask>
          {car.polys.map(
            (p) =>
              p.gradient && (
                <linearGradient
                  key={p.gradient.id}
                  id={id(p.gradient.id)}
                  gradientUnits="userSpaceOnUse"
                  x1={p.gradient.x1}
                  y1={p.gradient.y1}
                  x2={p.gradient.x2}
                  y2={p.gradient.y2}
                >
                  {p.gradient.stops.map(([offset, color]) => (
                    <stop key={offset} offset={offset} stopColor={color} />
                  ))}
                </linearGradient>
              ),
          )}
        </defs>

        <polygon className="car__floor" points={car.floor} fill={url('floor')} />
        <g className="car__reflection" mask={url('reflect')} opacity="0.3">
          {car.reflection.map((p) => (
            <polygon key={p.key} points={p.points} fill={p.fill} stroke={p.fill} strokeWidth="0.5" strokeLinejoin="round" />
          ))}
        </g>
        <polygon className="car__shadow" points={car.shadow} fill="#000" opacity="0.75" filter={url('blur-lg')} />
        {car.contacts.map((c, i) => (
          <polygon key={i} points={c} fill="#000" opacity="0.9" filter={url('blur-sm')} />
        ))}
        {car.polys.map((p) => {
          const fill = p.gradient ? url(p.gradient.id) : p.fill;
          return (
            <Fragment key={p.key}>
              <polygon
                points={p.points}
                fill={fill}
                stroke={p.stroke ?? fill}
                strokeWidth={p.stroke ? 0.5 : 0.6}
                strokeLinejoin="round"
              />
              {p.plateTransform && <NumberPlate transform={p.plateTransform} registration={registration} />}
            </Fragment>
          );
        })}
      </svg>
    </div>
  );
}
