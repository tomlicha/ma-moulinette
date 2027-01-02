/**
 * Notre logo (`public/favicon.svg`, le M des cols) en écusson cousu sur le devant d'une coiffe : posé sur la toile déjà
 * construite, décollé d'un rien, une couche par couleur. Les couleurs sont peintes sur une zone blanche.
 */
import { BufferGeometry, CatmullRomCurve3, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial, Raycaster, ShapeUtils, TubeGeometry, Vector2, Vector3 } from 'three';
import { REGION, type RegionName } from '../../src/render/core/asset-contract.ts';
import { srgbToLinear } from './gltf.ts';
import { toWorld, type Frame } from './head.ts';
import type { MeshBuilder, Skin } from './mesh.ts';
import type { V3 } from './sdf.ts';
import { geo } from './surface.ts';

type P2 = [number, number];

/** Le carré arrondi du logo, dans son repère de 100 × 100. */
const OUTLINE: P2[] = (
  [[78, 22, -90], [78, 78, 0], [22, 78, 90], [22, 22, 180]] as const
).flatMap(([cx, cy, from]) =>
  Array.from({ length: 9 }, (_, k): P2 => {
    const a = ((from + (k * 90) / 8) * Math.PI) / 180;
    return [cx + 22 * Math.cos(a), cy + 22 * Math.sin(a)];
  }),
);

/** Fond, montagnes claires, montagnes sombres, neige : de dessous en dessus. */
export const LOGO_LAYERS: { colour: number; shapes: P2[][] }[] = [
  { colour: 0xbfe0f0, shapes: [OUTLINE] },
  { colour: 0xff8743, shapes: [[[13, 76], [34, 27], [34, 52], [28, 76]], [[50, 54], [66, 27], [66, 52], [50, 74]]] },
  { colour: 0xc2410c, shapes: [[[34, 27], [50, 54], [50, 74], [34, 52]], [[66, 27], [87, 76], [72, 76], [66, 52]]] },
  { colour: 0xffffff, shapes: [[[34, 27], [40.5, 38], [34, 36], [28.8, 39]], [[66, 27], [71.2, 39], [66, 36], [59.5, 38]]] },
];

/** La peinture (écart à la zone blanche) d'une couleur du logo. */
export const logoPaint = (hex: number): V3 => [srgbToLinear(((hex >> 16) & 255) / 255) - 1, srgbToLinear(((hex >> 8) & 255) / 255) - 1, srgbToLinear((hex & 255) / 255) - 1];

/** Côté, dans le repère 100 × 100, des triangles découpés fin pour suivre le galbe. */
const CELL = 12;

export interface BadgeAt {
  /** Hauteur de son milieu, repère de la tête. */
  y: number;
  /** Côté du carré, en mètres. */
  size: number;
}

/**
 * Coud le logo sur la toile faite des triangles `[from, to[` de `b`, vue de face. Une erreur si un de ses points tombe
 * à côté de la toile : un écusson ne pend pas dans le vide.
 */
export function addBadge(b: MeshBuilder, F: Frame, surface: { from: number; to: number }, at: BadgeAt, region: RegionName, skin: Skin): void {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(b.positions, 3));
  g.setIndex(b.indices.slice(surface.from * 3, surface.to * 3));
  const cloth = new Mesh(g, new MeshBasicMaterial({ side: DoubleSide }));
  const ray = new Raycaster();
  const toward = toWorld(F, [0, 0, 0]).sub(toWorld(F, [0, 0, 1])).normalize();
  const hit = (x: number, y: number) => {
    ray.set(toWorld(F, [x, y, 0.4]), toward);
    const p = ray.intersectObject(cloth)[0]?.point;
    if (!p) throw new Error(`logo hors de la toile : x=${x.toFixed(4)} y=${y.toFixed(4)}`);
    return p;
  };
  /** Le point (u, v) du logo posé sur la toile, décollé de `lift`. Vu de face, u va vers la gauche de la tête. */
  const place = (u: number, v: number, lift: number) => {
    const x = ((u - 50) / 100) * at.size;
    const y = at.y - ((v - 50) / 100) * at.size;
    const d = 0.0005;
    const p = hit(x, y);
    const n = hit(x + d, y).sub(hit(x - d, y)).cross(hit(x, y + d).sub(hit(x, y - d))).normalize();
    if (n.dot(toward) > 0) n.negate();
    return { p: p.clone().addScaledVector(n, lift), n };
  };
  LOGO_LAYERS.forEach(({ colour, shapes }, layer) => {
    const paint = logoPaint(colour);
    for (const shape of shapes) {
      const contour = shape.map(([u, v]) => new Vector2(u, v));
      for (const tri of ShapeUtils.triangulateShape(contour, [])) {
        const [a, c, d] = tri.map((i) => contour[i]!) as [Vector2, Vector2, Vector2];
        const N = Math.max(1, Math.ceil(Math.max(a.distanceTo(c), c.distanceTo(d), d.distanceTo(a)) / CELL));
        const verts: { p: Vector3; n: Vector3; region: number; skin: Skin; paint: V3 }[] = [];
        const rows: number[][] = [];
        const is: number[] = [];
        for (let i = 0; i <= N; i++) {
          rows.push([]);
          for (let j = 0; j <= N - i; j++) {
            const point = a.clone().addScaledVector(c.clone().sub(a), i / N).addScaledVector(d.clone().sub(a), j / N);
            const { p, n } = place(point.x, point.y, 0.002 + layer * 0.00035);
            rows[i]!.push(verts.length);
            verts.push({ p, n, region: REGION[region], skin, paint });
          }
        }
        const face = (i0: number, i1: number, i2: number) => {
          const [p0, p1, p2] = [verts[i0]!, verts[i1]!, verts[i2]!];
          const out = p1.p.clone().sub(p0.p).cross(p2.p.clone().sub(p0.p)).dot(p0.n) > 0;
          is.push(i0, out ? i1 : i2, out ? i2 : i1);
        };
        for (let i = 0; i < N; i++)
          for (let j = 0; j < N - i; j++) {
            face(rows[i]![j]!, rows[i + 1]![j]!, rows[i]![j + 1]!);
            if (j < N - i - 1) face(rows[i + 1]![j]!, rows[i + 1]![j + 1]!, rows[i]![j + 1]!);
          }
        b.addMesh(verts, is);
      }
    }
  });
  // Le tour de l'écusson, cousu.
  const edge = OUTLINE.map(([u, v]) => place(u, v, 0.0018).p);
  const rim = new TubeGeometry(new CatmullRomCurve3(edge, true), 64, 0.0007, 4, true);
  geo(b, skin, rim, REGION[region], (p) => p.clone(), -0.04);
}
