/** Essai (jetable) : surfaces paramétriques lisses. */
import { Vector3, type BufferGeometry } from 'three';
import type { MeshBuilder } from '../../assets/mesh.ts';

export type V = [number, number, number];
/** Finesse du maillage : celle des planches validées, ou la version allégée (`OPT=1`). */
export const q = (full: number, light: number) => (process.env.OPT ? light : full);
/** Côtés d'un tube allégé selon son épaisseur : un fil n'a pas besoin de huit faces. */
export const sides = (radius: number) => q(8, radius < 0.0008 ? 3 : radius < 0.0015 ? 4 : radius < 0.004 ? 6 : 8);
export const sm = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Courbe lisse (Hermite monotone) par des points [x, y] croissants en x. */
export function curve1(k: [number, number][]): (x: number) => number {
  const n = k.length;
  const d = k.slice(0, -1).map((p, i) => (k[i + 1]![1] - p[1]) / (k[i + 1]![0] - p[0]));
  const m = k.map((_, i) => (i === 0 ? d[0]! : i === n - 1 ? d[n - 2]! : d[i - 1]! * d[i]! <= 0 ? 0 : (d[i - 1]! + d[i]!) / 2));
  return (x) => {
    if (x <= k[0]![0]) return k[0]![1];
    if (x >= k[n - 1]![0]) return k[n - 1]![1];
    let i = 0;
    while (x > k[i + 1]![0]) i++;
    const [x0, y0] = k[i]!, [x1, y1] = k[i + 1]!;
    const h = x1 - x0, t = (x - x0) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * m[i]! + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * m[i + 1]!;
  };
}

const skin = { joints: [0], weights: [1] };

export interface GridOpts {
  flip?: boolean;
  /** Vers où regardent les faces : une direction, ou depuis `center`. */
  outward: V | 'radial' | 'radial-up' | 'radial-down';
  center?: Vector3;
  /** Écart relatif de teinte à la zone (−0.2 : 20 % plus sombre), ou triplet. */
  paint?: (u: number, v: number) => number | V;
}

/** Surface (u, v) → point, à normales lissées ; chaque quad a une seule zone. */
export function grid(b: MeshBuilder, us: number[], vs: number[], at: (u: number, v: number) => Vector3, region: (u: number, v: number) => number, o: GridOpts): void {
  const P = vs.map((v) => us.map((u) => at(u, v)));
  const N = vs.map((_, j) => us.map((__, i) => {
    const du = P[j]![Math.min(us.length - 1, i + 1)]!.clone().sub(P[j]![Math.max(0, i - 1)]!);
    const dv = P[Math.min(vs.length - 1, j + 1)]![i]!.clone().sub(P[Math.max(0, j - 1)]![i]!);
    return du.cross(dv);
  }));
  // Les pôles (rangée réduite à un point) prennent la normale de la rangée voisine.
  N.forEach((row, j) => row.forEach((n, i) => {
    if (n.lengthSq() < 1e-16) n.copy(N[j === 0 ? 1 : j - 1]![i]!);
    n.normalize();
  }));
  // Orientation : on la décide sur l'ensemble de la surface.
  let score = 0;
  P.forEach((row, j) => row.forEach((p, i) => {
    let want: Vector3;
    if (Array.isArray(o.outward)) want = new Vector3(...o.outward);
    else {
      want = p.clone().sub(o.center!).normalize();
      if (o.outward === 'radial-up') want.y += 1.5;
      if (o.outward === 'radial-down') want.y -= 1.5;
    }
    score += N[j]![i]!.dot(want);
  }));
  const sign = score < 0 ? -1 : 1;
  const paintAt = (i: number, j: number): V => {
    const p = o.paint?.(us[i]!, vs[j]!) ?? 0;
    return typeof p === 'number' ? [p, p, p] : p;
  };
  const verts: { p: Vector3; n: Vector3; region: number; skin: typeof skin; paint: V }[] = [];
  const known = new Map<string, number>();
  const idx: number[] = [];
  const vert = (i: number, j: number, r: number) => {
    const key = `${i} ${j} ${r}`;
    let k = known.get(key);
    if (k === undefined) {
      known.set(key, (k = verts.length));
      verts.push({ p: P[j]![i]!, n: N[j]![i]!.clone().multiplyScalar(sign), region: r, skin, paint: paintAt(i, j) });
    }
    return k;
  };
  for (let j = 0; j < vs.length - 1; j++)
    for (let i = 0; i < us.length - 1; i++) {
      const r = region((us[i]! + us[i + 1]!) / 2, (vs[j]! + vs[j + 1]!) / 2);
      if (r < 0) continue;
      const a = vert(i, j, r), c = vert(i + 1, j, r), d = vert(i + 1, j + 1, r), e = vert(i, j + 1, r);
      if (sign > 0) idx.push(a, c, d, a, d, e);
      else idx.push(a, d, c, a, e, d);
    }
  b.addMesh(verts, idx);
}

/** Une géométrie de three.js (tube, sphère…) dans une zone ; `flat` aplatit le long de sa normale (1 : ronde). */
export function geo(b: MeshBuilder, g: BufferGeometry, region: number, map: (p: Vector3) => Vector3, flat = 1, paint = 0): void {
  const pos = g.getAttribute('position'), nor = g.getAttribute('normal');
  const verts = [];
  for (let i = 0; i < pos.count; i++) {
    const p = new Vector3().fromBufferAttribute(pos, i), n = new Vector3().fromBufferAttribute(nor, i);
    if (flat !== 1) {
      // Section aplatie : on rapproche le sommet de l'axe du tube dans la direction verticale.
      const axis = p.clone().addScaledVector(n, -(g as unknown as { parameters: { radius: number } }).parameters.radius);
      p.y = axis.y + (p.y - axis.y) * (1 / flat > 1 ? 1 : 1);
      p.z = axis.z + (p.z - axis.z) * flat;
    }
    const w = map(p);
    const wn = map(p.clone().addScaledVector(n, 0.001)).sub(w).normalize();
    verts.push({ p: w, n: wn, region, skin, paint: [paint, paint, paint] });
  }
  const index = g.getIndex()!;
  b.addMesh(verts, index.array);
}
