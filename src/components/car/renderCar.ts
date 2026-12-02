import { shutPose, type CarModel, type CarPose, type Face, type Material, type Vec3 } from './model945';

/**
 * Tiny dependency-free 3D renderer for the car: rotates the model, culls back faces,
 * sorts by depth and shades each face into SVG polygons.
 *
 * Shading is "studio" style rather than flat: every large face gets a vertical
 * gradient computed from its normal tilted up and down, which reads as a rounded
 * panel. A mirrored pass gives the floor reflection.
 */

export type RGB = [number, number, number];

export interface RenderOptions {
  yaw: number;
  pitch: number;
  paint: RGB;
  glass: RGB;
  width: number;
  height: number;
  scale: number;
  /** Vertical position of the model centre, as a fraction of the height. */
  centerY?: number;
  /** Open doors / tailgate and highlighted parts. */
  pose?: CarPose;
  /** Paint colour for highlighted parts. */
  accent?: RGB;
}

export interface Gradient {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  stops: [number, string][];
}

export interface Poly {
  key: string;
  points: string;
  fill: string;
  /** Set when the face is gradient-shaded; fill is then url(#id). */
  gradient?: Gradient;
  /** Hairline highlight along panel edges. */
  stroke?: string;
  /**
   * For number plates: SVG matrix() that maps a 520 × 110 box (plate millimetres,
   * text upright, origin top-left) onto the plate as seen on screen.
   */
  plateTransform?: string;
}

export interface CarRender {
  polys: Poly[];
  /** Mirror image of the car below the floor, drawn faintly. */
  reflection: Poly[];
  floor: string;
  /** Soft shadow under the whole car. */
  shadow: string;
  /** Dark contact patches under the tyres. */
  contacts: string[];
  /** Screen y of the floor under the car centre (where the reflection starts). */
  floorY: number;
}

/** Size of the box that plateTransform maps onto the plate (real Swedish plate, mm). */
export const PLATE_BOX = { width: 520, height: 110 } as const;

type P = [number, number];

const CAMERA_DISTANCE = 14;
const MODEL_CENTER_Y = 0.72;

const norm = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
};
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a: Vec3, b: Vec3, k: number): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

// Studio key light, fixed relative to the viewer (upper left, slightly in front), plus a soft top light.
const LIGHT = norm([-0.45, 0.8, 0.5]);
const HALF = norm([LIGHT[0], LIGHT[1], LIGHT[2] + 1]);
const TOP = norm([0.2, 1, 0.3]);

interface MaterialLook {
  color?: RGB;
  /** Multiplier on the paint colour (for panel seams). */
  paintTone?: number;
  ambient: number;
  specular: number;
  shininess: number;
  /** Gradient-shade this material (large surfaces only). */
  smooth?: boolean;
}

const looks: Record<Material, MaterialLook> = {
  paint: { ambient: 0.28, specular: 0.6, shininess: 26, smooth: true },
  glass: { ambient: 0.55, specular: 0.9, shininess: 50, smooth: true },
  trim: { color: [26, 27, 29], ambient: 0.55, specular: 0.18, shininess: 12 },
  seam: { paintTone: 0.45, ambient: 0.4, specular: 0.05, shininess: 8 },
  chrome: { color: [172, 177, 184], ambient: 0.5, specular: 0.9, shininess: 34, smooth: true },
  headlight: { color: [214, 220, 226], ambient: 0.85, specular: 0.6, shininess: 30 },
  taillight: { color: [196, 34, 28], ambient: 0.85, specular: 0.6, shininess: 30 },
  plate: { color: [170, 170, 162], ambient: 0.7, specular: 0.1, shininess: 10 },
  tire: { color: [16, 16, 17], ambient: 1, specular: 0.04, shininess: 6 },
  arch: { color: [6, 6, 7], ambient: 1, specular: 0, shininess: 1 },
  hub: { color: [150, 155, 161], ambient: 0.5, specular: 0.8, shininess: 26, smooth: true },
  underbody: { color: [10, 10, 11], ambient: 1, specular: 0, shininess: 1 },
  interior: { color: [30, 30, 33], ambient: 0.6, specular: 0.05, shininess: 4 },
};

function shadeRgb(material: Material, n: Vec3, o: RenderOptions, highlighted = false): RGB {
  const look = looks[material];
  const paint = highlighted && o.accent ? o.accent : o.paint;
  const base: RGB = look.color ?? (material === 'glass' ? o.glass : (paint.map((v) => v * (look.paintTone ?? 1)) as RGB));
  const diffuse = Math.max(0, dot(n, LIGHT)) * 0.8 + Math.max(0, dot(n, TOP)) * 0.25;
  const spec = look.specular * Math.pow(Math.max(0, dot(n, HALF)), look.shininess) * 255;
  const k = look.ambient + (1 - look.ambient) * Math.min(1, diffuse);
  return base.map((v) => Math.min(255, Math.round(v * k + spec))) as RGB;
}

const css = (c: RGB, a = 1) => (a === 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a})`);
const mix = (a: RGB, b: RGB, t: number): RGB => a.map((v, i) => Math.round(v + (b[i] - v) * t)) as RGB;
const SKY: RGB = [150, 162, 176];

/**
 * The plate rectangle comes in as [bottom z1, bottom z2, top z2, top z1].
 * Picks the corner order that reads left-to-right for the viewer (never mirrored)
 * and returns the affine matrix from the plate box to screen space.
 */
function plateMatrix([b1, b2, t2, t1]: P[]): string {
  let origin = t1;
  let u: P = [t2[0] - t1[0], t2[1] - t1[1]];
  let v: P = [b1[0] - t1[0], b1[1] - t1[1]];
  if (u[0] * v[1] - u[1] * v[0] < 0) {
    origin = t2;
    u = [t1[0] - t2[0], t1[1] - t2[1]];
    v = [b2[0] - t2[0], b2[1] - t2[1]];
  }
  const m = [u[0] / PLATE_BOX.width, u[1] / PLATE_BOX.width, v[0] / PLATE_BOX.height, v[1] / PLATE_BOX.height, origin[0], origin[1]];
  return `matrix(${m.map((n) => n.toFixed(4)).join(' ')})`;
}

export function renderCar(model: CarModel, o: RenderOptions): CarRender {
  const cy = Math.cos(o.yaw), sy = Math.sin(o.yaw);
  const cp = Math.cos(o.pitch), sp = Math.sin(o.pitch);
  const centerY = o.height * (o.centerY ?? 0.5);

  const rotate = ([x, y, z]: Vec3): Vec3 => {
    const x1 = x * cy + z * sy;
    const z1 = -x * sy + z * cy;
    return [x1, y * cp - z1 * sp, y * sp + z1 * cp];
  };
  const toView = ([x, y, z]: Vec3): Vec3 => rotate([x, y - MODEL_CENTER_Y, z]);
  const toScreen = ([x, y, z]: Vec3): P => {
    const f = CAMERA_DISTANCE / (CAMERA_DISTANCE - z);
    return [o.width / 2 + x * o.scale * f, centerY - y * o.scale * f];
  };
  const fmt = ([x, y]: P) => `${x.toFixed(1)},${y.toFixed(1)}`;
  const project = (p: Vec3) => fmt(toScreen(p));
  const upView = rotate([0, 1, 0]);
  const pose = o.pose ?? shutPose;
  const isOpen = (id: Face['part']) => !!id && (pose.open[id] ?? 0) > 0.001;

  /** One pass over the model. The mirrored pass flips the model through the floor (y = 0). */
  const pass = (mirror: boolean): Poly[] => {
    const flip = ([x, y, z]: Vec3): Vec3 => (mirror ? [x, -y, z] : [x, y, z]);
    const out: Poly[] = [];

    for (const group of model.groups(o.yaw, pose)) {
      const visible = group.faces
        .map((face: Face, i) => {
          const pts = face.pts.map((p) => toView(flip(p)));
          const n = rotate(flip(face.normal));
          const c = pts.reduce<Vec3>((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length, a[2] + p[2] / pts.length], [0, 0, 0]);
          const toCam: Vec3 = [-c[0], -c[1], CAMERA_DISTANCE - c[2]];
          return { face, i, pts, n, light: rotate(face.normal), depth: c[2], show: dot(n, toCam) > 0 };
        })
        .filter((f) => f.show)
        .sort((a, b) => a.depth - b.depth);

      for (const { face, i, pts, light } of visible) {
        const key = `${mirror ? 'r' : ''}${group.name}${i}`;
        const hi = !!face.part && pose.highlight.includes(face.part);
        out.push(mirror ? flat(key, face.material, pts, light, hi) : surface(key, face.material, pts, light, hi));
        face.overlays.forEach((ov, j) => {
          if (ov.when && !isOpen(ov.when)) return;
          const view = ov.pts.map((p) => toView(flip(p)));
          const k = `${key}.${j}`;
          const poly = mirror ? flat(k, ov.material, view, light) : surface(k, ov.material, view, light);
          if (ov.registration && !mirror) poly.plateTransform = plateMatrix(view.map(toScreen));
          out.push(poly);
        });
      }
    }
    return out;
  };

  const flat = (key: string, m: Material, pts: Vec3[], n: Vec3, hi = false): Poly => {
    const fill = css(shadeRgb(m, n, o, hi));
    return { key, points: pts.map(project).join(' '), fill };
  };

  /** Gradient-shaded face: the normal is tilted up at the top and down at the bottom, like a curved panel. */
  const surface = (key: string, m: Material, pts: Vec3[], n: Vec3, hi = false): Poly => {
    const screen = pts.map(toScreen);
    const points = screen.map(fmt).join(' ');
    if (!looks[m].smooth) return { key, points, fill: css(shadeRgb(m, n, o, hi)) };

    const ys = screen.map((p) => p[1]);
    const xs = screen.map((p) => p[0]);
    const x = (Math.min(...xs) + Math.max(...xs)) / 2;
    const [y1, y2] = [Math.min(...ys), Math.max(...ys)];
    if (y2 - y1 < 1.5) return { key, points, fill: css(shadeRgb(m, n, o, hi)) };

    const top = shadeRgb(m, norm(add(n, upView, 0.55)), o, hi);
    const mid = shadeRgb(m, n, o, hi);
    const bottom = shadeRgb(m, norm(add(n, upView, -0.7)), o, hi);
    const stops: [number, string][] =
      m === 'glass'
        ? [
            [0, css(mix(top, SKY, 0.35))],
            [0.42, css(mix(mid, SKY, 0.12))],
            [0.46, css(mid)],
            [1, css(mix(bottom, [0, 0, 0], 0.35))],
          ]
        : [
            [0, css(top)],
            [0.55, css(mid)],
            [1, css(mix(bottom, [0, 0, 0], 0.25))],
          ];
    const gradient: Gradient = { id: `g-${key}`, x1: x, y1, x2: x, y2, stops };
    return {
      key,
      points,
      fill: `url(#${gradient.id})`,
      gradient,
      stroke: m === 'paint' ? css(mix(top, [255, 255, 255], 0.25), 0.35) : undefined,
    };
  };

  const ring = (cx: number, cz: number, r: number, n = 48) =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      return project(toView([cx + Math.cos(a) * r, 0, cz + Math.sin(a) * r]));
    }).join(' ');

  const shadow = (
    [
      [2.45, 0, 0.95],
      [-2.45, 0, 0.95],
      [-2.45, 0, -0.95],
      [2.45, 0, -0.95],
    ] as Vec3[]
  )
    .map(project)
    .join(' ');

  return {
    polys: pass(false),
    reflection: pass(true),
    floor: ring(0, 0, 3.1, 64),
    shadow,
    contacts: model.wheels.map(([x, z]) => ring(x, z, 0.26, 20)),
    floorY: toScreen(toView([0, 0, 0]))[1],
  };
}
