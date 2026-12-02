/**
 * Low-poly Volvo 945 estate, built from two extruded side profiles
 * (lower body + greenhouse) with surface details as overlays.
 *
 * Units are metres. x = length (front is +x), y = up, z = width (right side is +z).
 * Approximate real dimensions: 4.85 m long, 1.75 m wide, 1.45 m tall (with rails), 2.77 m wheelbase.
 */

export type Vec3 = [number, number, number];
type P2 = [number, number];

export type Material =
  | 'paint'
  | 'glass'
  | 'trim'
  | 'chrome'
  | 'headlight'
  | 'taillight'
  | 'plate'
  | 'tire'
  | 'arch'
  | 'hub'
  | 'underbody';

export interface Face {
  pts: Vec3[];
  normal: Vec3;
  material: Material;
  /** Decals drawn on top of this face, only when the face itself is visible. */
  overlays: Overlay[];
}

export interface Overlay {
  /** Rectangle corners from onVertical(): bottom edge first (z1, z2), then top edge (z2, z1). */
  pts: Vec3[];
  material: Material;
  /** Number plate: the renderer draws the registration on it. */
  registration?: boolean;
}

export interface CarModel {
  body: Face[];
  cabin: Face[];
}

const BODY_HW = 0.87;
const CABIN_HW = 0.74;

/** Lower body side profile, counter-clockwise, front at +x. */
const bodyProfile: P2[] = [
  [2.38, 0.24], // 0 front bumper, bottom
  [2.45, 0.4], //  1
  [2.45, 0.5], //  2 bumper top
  [2.42, 0.76], // 3 bonnet front edge
  [0.92, 0.89], // 4 windscreen base
  [-2.38, 0.93], // 5 tailgate, lower edge of the glass
  [-2.42, 0.88], // 6
  [-2.44, 0.5], //  7 rear bumper top
  [-2.43, 0.4], //  8
  [-2.36, 0.24], // 9 rear bumper, bottom
];
const bodyEdges: Material[] = [
  'trim', // 0-1 front bumper
  'trim', // 1-2
  'paint', // 2-3 front panel (grille, headlights)
  'paint', // 3-4 bonnet
  'paint', // 4-5 under the greenhouse
  'paint', // 5-6
  'paint', // 6-7 lower tailgate (tail lights, plate)
  'trim', // 7-8 rear bumper
  'trim', // 8-9
  'underbody', // 9-0
];

/** Greenhouse profile, counter-clockwise: long flat roof, near-vertical tailgate. */
const cabinProfile: P2[] = [
  [0.95, 0.89], // windscreen base
  [0.08, 1.4], // roof front
  [-2.24, 1.42], // roof rear
  [-2.37, 0.93], // tailgate base
];
const cabinEdges: (Material | null)[] = ['glass', 'paint', 'paint', null];

// ---- helpers -----------------------------------------------------------------

function edgeNormal(a: P2, b: P2): Vec3 {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = Math.hypot(dx, dy);
  return [dy / l, -dx / l, 0];
}

function extrude(profile: P2[], hw: number, edges: (Material | null)[], side: Material) {
  const right: Face = { pts: profile.map(([x, y]) => [x, y, hw]), normal: [0, 0, 1], material: side, overlays: [] };
  const left: Face = { pts: profile.map(([x, y]) => [x, y, -hw]), normal: [0, 0, -1], material: side, overlays: [] };
  const strips = profile.map((a, i): Face | null => {
    const m = edges[i];
    if (!m) return null;
    const b = profile[(i + 1) % profile.length];
    return {
      pts: [
        [a[0], a[1], hw],
        [b[0], b[1], hw],
        [b[0], b[1], -hw],
        [a[0], a[1], -hw],
      ],
      normal: edgeNormal(a, b),
      material: m,
      overlays: [],
    };
  });
  return { right, left, strips };
}

const circle = (cx: number, cy: number, r: number, n = 22): P2[] =>
  Array.from({ length: n }, (_, i) => [cx + r * Math.cos((i / n) * Math.PI * 2), cy + r * Math.sin((i / n) * Math.PI * 2)]);

/** Adds the same 2D decal to both sides of a prism. */
function onSides(right: Face, left: Face, poly: P2[], material: Material, hw: number) {
  right.overlays.push({ pts: poly.map(([x, y]) => [x, y, hw]), material });
  left.overlays.push({ pts: poly.map(([x, y]) => [x, y, -hw]), material });
}

/** Rectangle (z1..z2, y1..y2) lying on a near-vertical strip between profile points a and b. */
function onVertical(a: P2, b: P2, z1: number, z2: number, y1: number, y2: number): Vec3[] {
  const xAt = (y: number) => a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]);
  return [
    [xAt(y1), y1, z1],
    [xAt(y1), y1, z2],
    [xAt(y2), y2, z2],
    [xAt(y2), y2, z1],
  ];
}

/** Rectangle (x1..x2, z1..z2) lying on a near-horizontal strip between profile points a and b. */
function onHorizontal(a: P2, b: P2, x1: number, x2: number, z1: number, z2: number): Vec3[] {
  const yAt = (x: number) => a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
  return [
    [x1, yAt(x1), z1],
    [x2, yAt(x2), z1],
    [x2, yAt(x2), z2],
    [x1, yAt(x1), z2],
  ];
}

const rect = (x1: number, x2: number, y1: number, y2: number): P2[] => [
  [x1, y1],
  [x2, y1],
  [x2, y2],
  [x1, y2],
];

// ---- build ---------------------------------------------------------------------

function build(): CarModel {
  const body = extrude(bodyProfile, BODY_HW, bodyEdges, 'paint');
  const cabin = extrude(cabinProfile, CABIN_HW, cabinEdges, 'paint');

  // Wheels: arch shadow, tyre, hub.
  for (const x of [1.4, -1.37]) {
    onSides(body.right, body.left, circle(x, 0.31, 0.37), 'arch', BODY_HW);
    onSides(body.right, body.left, circle(x, 0.31, 0.31), 'tire', BODY_HW);
    onSides(body.right, body.left, circle(x, 0.31, 0.19, 16), 'hub', BODY_HW);
  }
  // Side rubbing strips between the wheels.
  onSides(body.right, body.left, rect(1.82, 2.3, 0.5, 0.56), 'trim', BODY_HW);
  onSides(body.right, body.left, rect(-0.86, 0.98, 0.5, 0.56), 'trim', BODY_HW);
  onSides(body.right, body.left, rect(-2.34, -1.86, 0.5, 0.56), 'trim', BODY_HW);

  // Three side windows: front door, rear door, load area. Paint between them forms the pillars.
  onSides(
    cabin.right,
    cabin.left,
    [
      [0.8, 0.94],
      [0.14, 1.34],
      [-0.16, 1.34],
      [-0.16, 0.94],
    ],
    'glass',
    CABIN_HW,
  );
  onSides(cabin.right, cabin.left, rect(-1.12, -0.25, 0.94, 1.35), 'glass', CABIN_HW);
  onSides(
    cabin.right,
    cabin.left,
    [
      [-1.22, 0.94],
      [-1.22, 1.35],
      [-2.12, 1.36],
      [-2.22, 0.96],
    ],
    'glass',
    CABIN_HW,
  );

  // Roof rails.
  const roof = cabin.strips[1]!;
  const [c1, c2] = [cabinProfile[1], cabinProfile[2]];
  roof.overlays.push({ pts: onHorizontal(c1, c2, -2.1, -0.1, 0.6, 0.66), material: 'trim' });
  roof.overlays.push({ pts: onHorizontal(c1, c2, -2.1, -0.1, -0.66, -0.6), material: 'trim' });

  // Tailgate (upper): glass with the tall tail lights running up the corners.
  const gate = cabin.strips[2]!;
  const [c2b, c3] = [cabinProfile[2], cabinProfile[3]];
  gate.overlays.push({ pts: onVertical(c3, c2b, -0.6, 0.6, 0.98, 1.36), material: 'glass' });
  gate.overlays.push({ pts: onVertical(c3, c2b, 0.61, 0.74, 0.94, 1.32), material: 'trim' });
  gate.overlays.push({ pts: onVertical(c3, c2b, -0.74, -0.61, 0.94, 1.32), material: 'trim' });
  gate.overlays.push({ pts: onVertical(c3, c2b, 0.63, 0.73, 0.96, 1.3), material: 'taillight' });
  gate.overlays.push({ pts: onVertical(c3, c2b, -0.73, -0.63, 0.96, 1.3), material: 'taillight' });

  // Front panel: grille + wide rectangular headlights.
  const front = body.strips[2]!;
  const [f2, f3] = [bodyProfile[2], bodyProfile[3]];
  front.overlays.push({ pts: onVertical(f2, f3, -0.32, 0.32, 0.52, 0.74), material: 'chrome' });
  front.overlays.push({ pts: onVertical(f2, f3, -0.28, 0.28, 0.55, 0.71), material: 'trim' });
  front.overlays.push({ pts: onVertical(f2, f3, 0.37, 0.8, 0.56, 0.71), material: 'headlight' });
  front.overlays.push({ pts: onVertical(f2, f3, -0.8, -0.37, 0.56, 0.71), material: 'headlight' });

  // Front number plate on the bumper (Swedish plates are 520 × 110 mm).
  const bumper = body.strips[1]!;
  const f1 = bodyProfile[1];
  bumper.overlays.push({ pts: onVertical(f1, f2, -0.235, 0.235, 0.4, 0.5), material: 'plate', registration: true });

  // Lower tailgate: tail lights at the corners, number plate in the middle.
  const rear = body.strips[6]!;
  const [r6, r7] = [bodyProfile[6], bodyProfile[7]];
  rear.overlays.push({ pts: onVertical(r7, r6, 0.57, 0.87, 0.52, 0.9), material: 'trim' });
  rear.overlays.push({ pts: onVertical(r7, r6, -0.87, -0.57, 0.52, 0.9), material: 'trim' });
  rear.overlays.push({ pts: onVertical(r7, r6, 0.6, 0.86, 0.55, 0.87), material: 'taillight' });
  rear.overlays.push({ pts: onVertical(r7, r6, -0.86, -0.6, 0.55, 0.87), material: 'taillight' });
  rear.overlays.push({ pts: onVertical(r7, r6, -0.26, 0.26, 0.615, 0.725), material: 'plate', registration: true });

  const collect = (p: ReturnType<typeof extrude>) => [p.right, p.left, ...p.strips.filter((s): s is Face => !!s)];
  return { body: collect(body), cabin: collect(cabin) };
}

export const car945: CarModel = build();
