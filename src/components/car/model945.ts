/**
 * Low-poly Volvo 945 estate, built from two extruded side profiles
 * (lower body + greenhouse) with surface details as overlays.
 *
 * Units are metres. x = length (front is +x), y = up, z = width (right side is +z).
 * Approximate real dimensions: 4.85 m long, 1.75 m wide, 1.45 m tall (with rails), 2.77 m wheelbase.
 */

import type { Opening } from '../../types';

export type Vec3 = [number, number, number];
type P2 = [number, number];

export type Material =
  | 'paint'
  | 'glass'
  | 'trim'
  | 'seam'
  | 'chrome'
  | 'headlight'
  | 'taillight'
  | 'plate'
  | 'tire'
  | 'arch'
  | 'hub'
  | 'underbody'
  | 'interior';

export interface Face {
  pts: Vec3[];
  normal: Vec3;
  material: Material;
  /** Decals drawn on top of this face, only when the face itself is visible. */
  overlays: Overlay[];
  /** The opening this face belongs to (doors, tailgate), for highlighting. */
  part?: Opening;
}

export interface Overlay {
  /** Rectangle corners from onVertical(): bottom edge first (z1, z2), then top edge (z2, z1). */
  pts: Vec3[];
  material: Material;
  /** Number plate: the renderer draws the registration on it. */
  registration?: boolean;
  /** Only drawn while this opening is open (the hole a door leaves). */
  when?: Opening;
}

export interface FaceGroup {
  name: string;
  faces: Face[];
}

export interface CarModel {
  /**
   * Convex parts in back-to-front drawing order for the given yaw: the door mirror
   * on the far side is drawn before the body, the near one after the cabin.
   */
  groups(yaw: number, pose: CarPose): FaceGroup[];
  /** Tyre contact points (x, z) for floor shadows. */
  wheels: [number, number][];
}

const BODY_HW = 0.87;
const CABIN_HW = 0.74;
const WHEEL_X = [1.4, -1.37];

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

  // Wheels: arch shadow, tyre, alloy rim with five holes, centre cap.
  for (const x of WHEEL_X) {
    onSides(body.right, body.left, circle(x, 0.31, 0.37, 28), 'arch', BODY_HW);
    onSides(body.right, body.left, circle(x, 0.31, 0.31, 28), 'tire', BODY_HW);
    onSides(body.right, body.left, circle(x, 0.31, 0.205, 24), 'hub', BODY_HW);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + 0.3;
      onSides(body.right, body.left, circle(x + Math.cos(a) * 0.125, 0.31 + Math.sin(a) * 0.125, 0.048, 10), 'arch', BODY_HW);
    }
    onSides(body.right, body.left, circle(x, 0.31, 0.04, 10), 'chrome', BODY_HW);
  }

  // Door shut lines and handles (the rear door is cut around the wheel arch).
  onSides(body.right, body.left, rect(0.92, 0.935, 0.3, 0.885), 'seam', BODY_HW);
  onSides(body.right, body.left, rect(-0.21, -0.195, 0.3, 0.9), 'seam', BODY_HW);
  onSides(body.right, body.left, rect(-1.18, -1.165, 0.7, 0.91), 'seam', BODY_HW);
  onSides(body.right, body.left, rect(0.56, 0.7, 0.785, 0.81), 'trim', BODY_HW);
  onSides(body.right, body.left, rect(-0.45, -0.31, 0.79, 0.815), 'trim', BODY_HW);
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
  const bodyFaces = collect(body);
  const cabinFaces = collect(cabin);
  const right = doorMirror(1);
  const left = doorMirror(-1);
  const leaves = addLeaves(body, cabin);

  return {
    groups(yaw, pose) {
      // The right side (+z) faces the camera when cos(yaw) > 0.
      const [near, far] = Math.cos(yaw) > 0 ? [right, left] : [left, right];
      // Open leaves on the far side are drawn behind the body, near ones in front of it.
      const open = leaves.filter((l) => (pose.open[l.id] ?? 0) > 0.001);
      const leafGroup = (l: Leaf): FaceGroup => ({ name: l.id, faces: posed(l, pose.open[l.id]!) });
      return [
        ...open.filter((l) => !l.nearWhen(yaw)).map(leafGroup),
        { name: 'mf', faces: far },
        { name: 'b', faces: bodyFaces },
        { name: 'c', faces: cabinFaces },
        { name: 'mn', faces: near },
        ...open.filter((l) => l.nearWhen(yaw)).map(leafGroup),
      ];
    },
    wheels: WHEEL_X.flatMap((x): [number, number][] => [
      [x, BODY_HW - 0.14],
      [x, -(BODY_HW - 0.14)],
    ]),
  };
}

/** Axis-aligned box as six outward-facing quads. */
function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, material: Material): Face[] {
  const q = (pts: Vec3[], normal: Vec3): Face => ({ pts, normal, material, overlays: [] });
  return [
    q([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0]),
    q([[x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0]], [-1, 0, 0]),
    q([[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], [0, 1, 0]),
    q([[x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1]], [0, -1, 0]),
    q([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]),
    q([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1]),
  ];
}

/** Door mirror on the right (side = 1) or left (side = -1): body-coloured housing with glass facing back. */
function doorMirror(side: 1 | -1): Face[] {
  const [zi, zo] = [CABIN_HW + 0.03, CABIN_HW + 0.2];
  const faces = box(0.74, 0.88, 0.93, 1.05, side > 0 ? zi : -zo, side > 0 ? zo : -zi, 'paint');
  const back = faces[1];
  back.overlays.push({
    pts: [
      [0.739, 0.945, side > 0 ? zo - 0.015 : -zi],
      [0.739, 1.035, side > 0 ? zo - 0.015 : -zi],
      [0.739, 1.035, side > 0 ? zi : -zo + 0.015],
      [0.739, 0.945, side > 0 ? zi : -zo + 0.015],
    ],
    material: 'glass',
  });
  return faces;
}

// ---- openings (doors, tailgate) ---------------------------------------------------

export interface CarPose {
  /** How far each opening is open, 0 (shut) to 1 (fully open). */
  open: Partial<Record<Opening, number>>;
  /** Openings drawn in the accent colour, e.g. a door that is open. */
  highlight: Opening[];
}

export const shutPose: CarPose = { open: {}, highlight: [] };

/** A part that swings open: drawn as its own group only while it is open. */
interface Leaf {
  id: Opening;
  faces: Face[];
  /** Moves a point (or, with translate = false, a normal) to the given opening amount. */
  move(p: Vec3, amount: number, translate: boolean): Vec3;
  /** Whether the leaf is on the camera side, so it is drawn after the body rather than before. */
  nearWhen(yaw: number): boolean;
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** A flat panel seen from both sides: paint (with decals) outside, interior inside. */
function twoSided(pts: Vec3[], outward: Vec3, outside: Material, inside: Material, part: Opening, overlays: Overlay[] = []): Face[] {
  return [
    { pts, normal: outward, material: outside, overlays, part },
    { pts: [...pts].reverse(), normal: [-outward[0], -outward[1], -outward[2]], material: inside, overlays: [], part },
  ];
}

/** Normal of a planar polygon, flipped to point along `hint`. */
function planeNormal(pts: Vec3[], hint: Vec3): Vec3 {
  const n = unit(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])));
  return n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2] < 0 ? [-n[0], -n[1], -n[2]] : n;
}

interface DoorSpec {
  id: Opening;
  side: 1 | -1;
  hingeX: number;
  /** Lower panel outline (x, y), below the window line. */
  lower: P2[];
  /** Window frame outline above the belt line (x, y). */
  upper: P2[];
  window: P2[];
  handle: P2[];
  strip: P2[];
}

const BELT_Y = 0.89;
const FRAME_TOP = 1.38;
const DOOR_SWING = 1.05; // radians, about 60°

/** A side door hinged at its front edge, swinging outwards. */
function door(spec: DoorSpec): Leaf {
  const { side } = spec;
  const zLow = side * BODY_HW;
  // The window frame leans in with the tumblehome, from the belt line up to the roof.
  const zAt = (y: number) => side * (y <= BELT_Y ? BODY_HW : 0.8 + ((y - BELT_Y) / (FRAME_TOP - BELT_Y)) * (CABIN_HW - 0.8));
  const flat = (poly: P2[]): Vec3[] => poly.map(([x, y]) => [x, y, zLow]);
  const lean = (poly: P2[]): Vec3[] => poly.map(([x, y]) => [x, y, zAt(Math.max(y, BELT_Y + 1e-6))]);

  const lowerPts = flat(spec.lower);
  const upperPts = lean(spec.upper);
  const faces = [
    ...twoSided(lowerPts, [0, 0, side], 'paint', 'interior', spec.id, [
      { pts: flat(spec.strip), material: 'trim' },
      { pts: flat(spec.handle), material: 'trim' },
    ]),
    ...twoSided(upperPts, planeNormal(upperPts, [0, 0.3, side]), 'paint', 'interior', spec.id, [
      { pts: lean(spec.window), material: 'glass' },
    ]),
  ];

  return {
    id: spec.id,
    faces,
    move([x, y, z], amount, translate) {
      const a = amount * DOOR_SWING * side;
      const [hx, hz] = translate ? [spec.hingeX, zLow] : [0, 0];
      const dx = x - hx;
      const dz = z - hz;
      return [hx + dx * Math.cos(a) + dz * Math.sin(a), y, hz - dx * Math.sin(a) + dz * Math.cos(a)];
    },
    nearWhen: (yaw) => Math.cos(yaw) * side > 0,
  };
}

const TAILGATE_SWING = 1.3; // radians, about 75°

/** The tailgate, hinged at the rear edge of the roof, swinging up. */
function tailgate(): Leaf {
  const [c2, c3] = [cabinProfile[2], cabinProfile[3]];
  const hw = 0.6;
  const upper: Vec3[] = [
    [c2[0], c2[1], -hw],
    [c2[0], c2[1], hw],
    [c3[0], c3[1], hw],
    [c3[0], c3[1], -hw],
  ];
  const lowerTop: P2 = [-2.38, 0.93];
  const lowerBottom: P2 = [-2.44, 0.5];
  const lower: Vec3[] = [
    [lowerTop[0], lowerTop[1], -0.56],
    [lowerTop[0], lowerTop[1], 0.56],
    [lowerBottom[0], lowerBottom[1], 0.56],
    [lowerBottom[0], lowerBottom[1], -0.56],
  ];
  const faces = [
    ...twoSided(upper, edgeNormal(c2, c3), 'paint', 'interior', 'tailgate', [
      { pts: onVertical(c3, c2, -0.55, 0.55, 0.98, 1.36), material: 'glass' },
    ]),
    ...twoSided(lower, edgeNormal(lowerTop, lowerBottom), 'paint', 'interior', 'tailgate', [
      { pts: onVertical(lowerBottom, lowerTop, -0.26, 0.26, 0.615, 0.725), material: 'plate', registration: true },
    ]),
  ];
  return {
    id: 'tailgate',
    faces,
    move([x, y, z], amount, translate) {
      const t = amount * TAILGATE_SWING;
      const [hx, hy] = translate ? c2 : [0, 0];
      const dx = x - hx;
      const dy = y - hy;
      return [hx + dx * Math.cos(t) + dy * Math.sin(t), hy - dx * Math.sin(t) + dy * Math.cos(t), z];
    },
    nearWhen: (yaw) => Math.sin(yaw) > 0,
  };
}

const frontDoor = (id: Opening, side: 1 | -1): Leaf =>
  door({
    id,
    side,
    hingeX: 0.92,
    lower: rect(0.92, -0.205, 0.3, BELT_Y),
    upper: [
      [0.9, BELT_Y],
      [0.14, FRAME_TOP],
      [-0.205, FRAME_TOP],
      [-0.205, BELT_Y],
    ],
    window: [
      [0.8, 0.94],
      [0.14, 1.34],
      [-0.16, 1.34],
      [-0.16, 0.94],
    ],
    handle: rect(0.56, 0.7, 0.785, 0.81),
    strip: rect(-0.205, 0.92, 0.5, 0.56),
  });

const REAR_DOOR_LOWER: P2[] = [
  [-0.205, 0.3],
  [-1.0, 0.3],
  [-1.1, 0.55],
  [-1.17, 0.66],
  [-1.17, BELT_Y],
  [-0.205, BELT_Y],
];

const rearDoor = (id: Opening, side: 1 | -1): Leaf =>
  door({
    id,
    side,
    hingeX: -0.205,
    lower: REAR_DOOR_LOWER,
    upper: rect(-0.205, -1.17, BELT_Y, FRAME_TOP),
    window: rect(-1.12, -0.25, 0.94, 1.35),
    handle: rect(-0.45, -0.31, 0.79, 0.815),
    strip: rect(-0.86, -0.205, 0.5, 0.56),
  });

/**
 * Builds the opening leaves and adds the dark openings they leave in the body,
 * shown only while the leaf is open. Call last, so the openings cover earlier decals.
 */
function addLeaves(body: ReturnType<typeof extrude>, cabin: ReturnType<typeof extrude>): Leaf[] {
  const cut = (face: Face, poly: P2[], z: number, when: Opening) =>
    face.overlays.push({ pts: poly.map(([x, y]): Vec3 => [x, y, z]), material: 'interior', when });

  for (const side of [1, -1] as const) {
    const [b, c] = side > 0 ? [body.right, cabin.right] : [body.left, cabin.left];
    const front: Opening = side > 0 ? 'frontRight' : 'frontLeft';
    const rear: Opening = side > 0 ? 'rearRight' : 'rearLeft';
    cut(b, rect(0.92, -0.205, 0.33, BELT_Y), side * BODY_HW, front);
    cut(
      c,
      [
        [0.88, 0.89],
        [0.1, 1.38],
        [-0.205, 1.38],
        [-0.205, 0.89],
      ],
      side * CABIN_HW,
      front,
    );
    cut(b, REAR_DOOR_LOWER.map(([x, y]): P2 => [x, Math.max(y, 0.33)]), side * BODY_HW, rear);
    cut(c, rect(-0.205, -1.17, 0.89, 1.38), side * CABIN_HW, rear);
  }

  const [c2, c3] = [cabinProfile[2], cabinProfile[3]];
  cabin.strips[2]!.overlays.push({ pts: onVertical(c3, c2, -0.6, 0.6, 0.94, 1.41), material: 'interior', when: 'tailgate' });
  const [r6, r7] = [bodyProfile[6], bodyProfile[7]];
  body.strips[6]!.overlays.push({ pts: onVertical(r7, r6, -0.56, 0.56, 0.52, 0.87), material: 'interior', when: 'tailgate' });

  return [frontDoor('frontRight', 1), frontDoor('frontLeft', -1), rearDoor('rearRight', 1), rearDoor('rearLeft', -1), tailgate()];
}

/** The leaf's faces moved to the given opening amount. */
function posed(leaf: Leaf, amount: number): Face[] {
  const move = (p: Vec3) => leaf.move(p, amount, true);
  return leaf.faces.map((f) => ({
    ...f,
    pts: f.pts.map(move),
    normal: leaf.move(f.normal, amount, false),
    overlays: f.overlays.map((o) => ({ ...o, pts: o.pts.map(move) })),
  }));
}

export const car945: CarModel = build();
