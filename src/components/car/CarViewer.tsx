import { Fragment, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { car945 } from './model945';
import { PLATE_BOX, renderCar, type RGB } from './renderCar';

export type CarMode = 'idle' | 'heating' | 'pending' | 'offline';

const WIDTH = 360;
const HEIGHT = 210;
const PITCH = 0.26;
const START_YAW = -0.62; // three-quarter front view
const GLASS: Record<CarMode, RGB> = {
  idle: [24, 28, 33],
  offline: [24, 28, 33],
  pending: [30, 38, 48],
  heating: [74, 44, 26],
};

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

/** Interactive 3D overview of the car. Drag horizontally to rotate. */
export function CarViewer({
  paint,
  mode,
  label,
  registration,
}: {
  paint: RGB;
  mode: CarMode;
  label: string;
  /** Shown on the number plates, e.g. "ABC 123". */
  registration?: string | null;
}) {
  const [yaw, setYaw] = useState(START_YAW);
  const drag = useRef<{ x: number; t: number } | null>(null);
  const velocity = useRef(0);
  const frame = useRef(0);

  const { polys, floor, shadow } = useMemo(
    () => renderCar(car945, { yaw, pitch: PITCH, paint, glass: GLASS[mode], width: WIDTH, height: HEIGHT, scale: 60 }),
    [yaw, paint, mode],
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
          <filter id="car-shadow" x="-30%" y="-60%" width="160%" height="220%">
            <feGaussianBlur stdDeviation="7" />
          </filter>
        </defs>
        <polygon className="car__floor" points={floor} />
        <polygon points={shadow} fill="#000" opacity="0.7" filter="url(#car-shadow)" />
        {polys.map((p) => (
          <Fragment key={p.key}>
            <polygon points={p.points} fill={p.fill} stroke={p.fill} strokeWidth="0.6" strokeLinejoin="round" />
            {p.plateTransform && <NumberPlate transform={p.plateTransform} registration={registration} />}
          </Fragment>
        ))}
      </svg>
    </div>
  );
}
