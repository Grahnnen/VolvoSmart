import type { CarModel, Material, Vec3 } from './model945';

/**
 * Tiny dependency-free 3D renderer: rotates the model, culls back faces,
 * sorts by depth and flat-shades each face into SVG polygons.
 * Both prisms are convex, so culling + per-group depth sorting is enough.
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
}

export interface Poly {
  key: string;
  points: string;
  fill: string;
  /**
   * For number plates: SVG matrix() that maps a 520 × 110 box (plate millimetres,
   * text upright, origin top-left) onto the plate as seen on screen.
   */
  plateTransform?: string;
}

/** Size of the box that plateTransform maps onto the plate (real Swedish plate, mm). */
export const PLATE_BOX = { width: 520, height: 110 } as const;

type P = [number, number];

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

const CAMERA_DISTANCE = 14;
const MODEL_CENTER_Y = 0.72;

const norm = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
};
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Studio light, fixed relative to the viewer (upper left, slightly in front).
const LIGHT = norm([-0.45, 0.8, 0.5]);
const HALF = norm([LIGHT[0], LIGHT[1], LIGHT[2] + 1]);

interface MaterialLook {
  color?: RGB;
  ambient: number;
  specular: number;
  shininess: number;
}

const looks: Record<Material, MaterialLook> = {
  paint: { ambient: 0.32, specular: 0.55, shininess: 22 },
  glass: { ambient: 0.6, specular: 0.7, shininess: 40 },
  trim: { color: [30, 31, 33], ambient: 0.55, specular: 0.12, shininess: 10 },
  chrome: { color: [150, 155, 162], ambient: 0.5, specular: 0.8, shininess: 30 },
  headlight: { color: [196, 202, 208], ambient: 0.8, specular: 0.5, shininess: 30 },
  taillight: { color: [214, 44, 34], ambient: 0.85, specular: 0.5, shininess: 30 },
  plate: { color: [170, 170, 162], ambient: 0.7, specular: 0.1, shininess: 10 },
  tire: { color: [17, 17, 18], ambient: 1, specular: 0, shininess: 1 },
  arch: { color: [8, 8, 9], ambient: 1, specular: 0, shininess: 1 },
  hub: { color: [132, 137, 143], ambient: 0.55, specular: 0.6, shininess: 20 },
  underbody: { color: [12, 12, 13], ambient: 1, specular: 0, shininess: 1 },
};

function shade(material: Material, n: Vec3, o: RenderOptions): string {
  const look = looks[material];
  const base = look.color ?? (material === 'glass' ? o.glass : o.paint);
  const diffuse = Math.max(0, dot(n, LIGHT));
  const spec = look.specular * Math.pow(Math.max(0, dot(n, HALF)), look.shininess) * 255;
  const k = look.ambient + (1 - look.ambient) * diffuse;
  const c = base.map((v) => Math.min(255, Math.round(v * k + spec)));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

export function renderCar(model: CarModel, o: RenderOptions): { polys: Poly[]; floor: string; shadow: string } {
  const cy = Math.cos(o.yaw), sy = Math.sin(o.yaw);
  const cp = Math.cos(o.pitch), sp = Math.sin(o.pitch);

  const toView = ([x, y, z]: Vec3, isNormal = false): Vec3 => {
    const yy = isNormal ? y : y - MODEL_CENTER_Y;
    const x1 = x * cy + z * sy;
    const z1 = -x * sy + z * cy;
    return [x1, yy * cp - z1 * sp, yy * sp + z1 * cp];
  };
  const toScreen = ([x, y, z]: Vec3): P => {
    const f = CAMERA_DISTANCE / (CAMERA_DISTANCE - z);
    return [o.width / 2 + x * o.scale * f, o.height / 2 - y * o.scale * f];
  };
  const project = (p: Vec3) => {
    const [x, y] = toScreen(p);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  };

  const polys: Poly[] = [];
  (['body', 'cabin'] as const).forEach((group) => {
    const visible = model[group]
      .map((face, i) => {
        const pts = face.pts.map((p) => toView(p));
        const n = toView(face.normal, true);
        const c = pts.reduce<Vec3>((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length, a[2] + p[2] / pts.length], [0, 0, 0]);
        const toCam: Vec3 = [-c[0], -c[1], CAMERA_DISTANCE - c[2]];
        return { face, i, pts, n, depth: c[2], show: dot(n, toCam) > 0 };
      })
      .filter((f) => f.show)
      .sort((a, b) => a.depth - b.depth);

    for (const { face, i, pts, n } of visible) {
      const fill = shade(face.material, n, o);
      polys.push({ key: `${group}${i}`, points: pts.map(project).join(' '), fill });
      face.overlays.forEach((ov, j) => {
        const view = ov.pts.map((p) => toView(p));
        polys.push({
          key: `${group}${i}.${j}`,
          points: view.map(project).join(' '),
          fill: shade(ov.material, n, o),
          plateTransform: ov.registration ? plateMatrix(view.map(toScreen)) : undefined,
        });
      });
    }
  });

  const ring = (r: number, n = 48) =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      return project(toView([Math.cos(a) * r, 0, Math.sin(a) * r]));
    }).join(' ');

  const shadow = (
    [
      [2.5, 0, 1.0],
      [-2.5, 0, 1.0],
      [-2.5, 0, -1.0],
      [2.5, 0, -1.0],
    ] as Vec3[]
  )
    .map((p) => project(toView(p)))
    .join(' ');

  return { polys, floor: ring(2.75), shadow };
}
