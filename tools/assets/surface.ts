/**
 * Surfaces paramétriques, tubes et géométries de three.js posés dans un `MeshBuilder` : les coiffes et leurs coutures.
 * Les points sont en monde, les zones et la peinture comme dans `mesh.ts`.
 */
import { CatmullRomCurve3, TubeGeometry, Vector3, type BufferGeometry } from 'three';
import type { MeshBuilder, Skin } from './mesh.ts';
import type { V3 } from './sdf.ts';

/** Courbe lisse (Hermite monotone) par des points [x, y] croissants en x : sans les paliers de `keys`. */
export function curve1(k: [number, number][]): (x: number) => number {
  const n = k.length;
  const d = k.slice(0, -1).map((p, i) => (k[i + 1]![1] - p[1]) / (k[i + 1]![0] - p[0]));
  const m = k.map((_, i) => (i === 0 ? d[0]! : i === n - 1 ? d[n - 2]! : d[i - 1]! * d[i]! <= 0 ? 0 : (d[i - 1]! + d[i]!) / 2));
  return (x) => {
    if (x <= k[0]![0]) return k[0]![1];
    if (x >= k[n - 1]![0]) return k[n - 1]![1];
    let i = 0;
    while (x > k[i + 1]![0]) i++;
    const [x0, y0] = k[i]!;
    const [x1, y1] = k[i + 1]!;
    const h = x1 - x0;
    const t = (x - x0) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * m[i]! + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * m[i + 1]!;
  };
}

export interface GridOpts {
  /** Vers où regardent les faces : une direction, ou depuis `center`. */
  outward: V3 | 'radial';
  center?: Vector3;
  /** Écart relatif de teinte à la zone (−0,2 : 20 % plus sombre). */
  paint?: (u: number, v: number) => number;
}

/** Surface (u, v) → point, à normales lissées ; chaque quad a une seule zone. */
export function grid(b: MeshBuilder, skin: Skin, us: number[], vs: number[], at: (u: number, v: number) => Vector3, region: (u: number, v: number) => number, o: GridOpts): void {
  const P = vs.map((v) => us.map((u) => at(u, v)));
  const N = vs.map((_, j) =>
    us.map((__, i) => {
      const du = P[j]![Math.min(us.length - 1, i + 1)]!.clone().sub(P[j]![Math.max(0, i - 1)]!);
      const dv = P[Math.min(vs.length - 1, j + 1)]![i]!.clone().sub(P[Math.max(0, j - 1)]![i]!);
      return du.cross(dv);
    }),
  );
  // Là où une rangée ou une colonne se réduit à un point (sommet d'une calotte, coins d'une visière), la normale vient
  // de la voisine : laissée nulle, la face se dessinait noire.
  const flat = (n: Vector3) => n.lengthSq() < 1e-16;
  N.forEach((row, j) =>
    row.forEach((n, i) => {
      if (flat(n)) n.copy([row[i + 1], row[i - 1], N[j + 1]?.[i], N[j - 1]?.[i]].find((other) => other && !flat(other))!);
      n.normalize();
    }),
  );
  // Orientation : on la décide sur l'ensemble de la surface.
  let score = 0;
  P.forEach((row, j) =>
    row.forEach((p, i) => {
      const want = Array.isArray(o.outward) ? new Vector3(...o.outward) : p.clone().sub(o.center!).normalize();
      score += N[j]![i]!.dot(want);
    }),
  );
  const sign = score < 0 ? -1 : 1;
  const verts: Parameters<MeshBuilder['addMesh']>[0] = [];
  const known = new Map<string, number>();
  const idx: number[] = [];
  const vert = (i: number, j: number, r: number) => {
    const key = `${i} ${j} ${r}`;
    let k = known.get(key);
    if (k === undefined) {
      known.set(key, (k = verts.length));
      const p = o.paint?.(us[i]!, vs[j]!) ?? 0;
      verts.push({ p: P[j]![i]!, n: N[j]![i]!.clone().multiplyScalar(sign), region: r, skin, paint: [p, p, p] });
    }
    return k;
  };
  for (let j = 0; j < vs.length - 1; j++)
    for (let i = 0; i < us.length - 1; i++) {
      const r = region((us[i]! + us[i + 1]!) / 2, (vs[j]! + vs[j + 1]!) / 2);
      const a = vert(i, j, r);
      const c = vert(i + 1, j, r);
      const d = vert(i + 1, j + 1, r);
      const e = vert(i, j + 1, r);
      if (sign > 0) idx.push(a, c, d, a, d, e);
      else idx.push(a, d, c, a, e, d);
    }
  b.addMesh(verts, idx);
}

/** Une géométrie de three.js (repère libre, amené en monde par `map`) dans une zone. */
export function geo(b: MeshBuilder, skin: Skin, g: BufferGeometry, region: number, map: (p: Vector3) => Vector3, paint = 0): void {
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const verts: Parameters<MeshBuilder['addMesh']>[0] = [];
  for (let i = 0; i < pos.count; i++) {
    const p = new Vector3().fromBufferAttribute(pos, i);
    const n = new Vector3().fromBufferAttribute(nor, i);
    const w = map(p);
    const wn = map(p.clone().addScaledVector(n, 0.001)).sub(w).normalize();
    verts.push({ p: w, n: wn, region, skin, paint: [paint, paint, paint] });
  }
  b.addMesh(verts, g.getIndex()!.array);
}

/** Côtés d'un tube selon son épaisseur : un fil n'a pas besoin de huit faces. */
const sides = (radius: number) => (radius < 0.0008 ? 3 : radius < 0.0015 ? 4 : radius < 0.004 ? 6 : 8);

export interface TubeLook {
  closed?: boolean;
  /** Aplatit le tube (1 : rond) le long de z du repère de `map`. */
  flat?: number;
  paint?: number;
}

/** Un cordon de rayon `radius` par les points `pts` (repère libre, amené en monde par `map`) : coutures, ganses, sangles. */
export function tube(b: MeshBuilder, skin: Skin, pts: V3[], radius: number, region: number, map: (p: Vector3) => Vector3, look: TubeLook = {}): void {
  const { closed = false, flat = 1, paint = 0 } = look;
  const path = new CatmullRomCurve3(pts.map((p) => new Vector3(...p)), closed);
  const g = new TubeGeometry(path, Math.max(12, Math.round(pts.length * 0.8)), radius, sides(radius), closed);
  if (flat !== 1) {
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    // Section aplatie : on rapproche chaque sommet de l'axe du tube.
    for (let i = 0; i < pos.count; i++) {
      const axis = pos.getZ(i) - nor.getZ(i) * radius;
      pos.setZ(i, axis + (pos.getZ(i) - axis) * flat);
    }
  }
  geo(b, skin, g, region, map, paint);
}
