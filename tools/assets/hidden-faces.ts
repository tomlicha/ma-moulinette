/**
 * Moins de triangles à l'image égale : retirer ceux qu'aucun regard n'atteint (dessous d'une mèche, dedans d'une
 * couture), puis les sommets qui ne servent plus. Une face n'en cache une autre que vue de face, comme dans le jeu.
 */
import type { MeshBuilder } from './mesh.ts';

/* ---------- Faces qu'on ne voit jamais ---------- */
interface Node { lo: number[]; hi: number[]; left?: Node; right?: Node; tris?: number[] }

function bvh(P: ArrayLike<number>, I: ArrayLike<number>, tris: number[]): Node {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const t of tris)
    for (let c = 0; c < 3; c++)
      for (let k = 0; k < 3; k++) {
        const v = P[I[t * 3 + c]! * 3 + k]!;
        if (v < lo[k]!) lo[k] = v;
        if (v > hi[k]!) hi[k] = v;
      }
  if (tris.length <= 6) return { lo, hi, tris };
  const ext = [0, 1, 2].map((k) => hi[k]! - lo[k]!);
  const axis = ext.indexOf(Math.max(...ext));
  const mid = (t: number) => P[I[t * 3]! * 3 + axis]! + P[I[t * 3 + 1]! * 3 + axis]! + P[I[t * 3 + 2]! * 3 + axis]!;
  const sorted = [...tris].sort((a, b) => mid(a) - mid(b));
  const half = sorted.length >> 1;
  return { lo, hi, left: bvh(P, I, sorted.slice(0, half)), right: bvh(P, I, sorted.slice(half)) };
}

/** La face `t`, tournée vers celui qui regarde (le jeu ne dessine que l'avant), coupe-t-elle le rayon (o, d) ? */
function hits(t: number, P: ArrayLike<number>, I: ArrayLike<number>, o: number[], d: number[]): boolean {
  const a = I[t * 3]! * 3, b = I[t * 3 + 1]! * 3, c = I[t * 3 + 2]! * 3;
  const e1x = P[b]! - P[a]!, e1y = P[b + 1]! - P[a + 1]!, e1z = P[b + 2]! - P[a + 2]!;
  const e2x = P[c]! - P[a]!, e2y = P[c + 1]! - P[a + 1]!, e2z = P[c + 2]! - P[a + 2]!;
  // Normale · d > 0 : la face regarde vers l'observateur, au bout du rayon.
  const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
  if (nx * d[0]! + ny * d[1]! + nz * d[2]! <= 0) return false;
  const px = d[1]! * e2z - d[2]! * e2y, py = d[2]! * e2x - d[0]! * e2z, pz = d[0]! * e2y - d[1]! * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-14) return false;
  const sx = o[0]! - P[a]!, sy = o[1]! - P[a + 1]!, sz = o[2]! - P[a + 2]!;
  const u = (sx * px + sy * py + sz * pz) / det;
  if (u < -1e-6 || u > 1 + 1e-6) return false;
  const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
  const v = (d[0]! * qx + d[1]! * qy + d[2]! * qz) / det;
  if (v < -1e-6 || u + v > 1 + 1e-6) return false;
  return (e2x * qx + e2y * qy + e2z * qz) / det > 1e-6;
}

/** Une face qui arrête le rayon (o, d), autre que `self` ; -1 s'il n'y en a pas. */
function blocker(node: Node, P: ArrayLike<number>, I: ArrayLike<number>, o: number[], d: number[], self: number): number {
  let t0 = 0, t1 = Infinity;
  for (let k = 0; k < 3; k++) {
    const a = (node.lo[k]! - o[k]!) / d[k]!, b = (node.hi[k]! - o[k]!) / d[k]!;
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  }
  if (t0 > t1) return -1;
  if (!node.tris) {
    const left = blocker(node.left!, P, I, o, d, self);
    return left >= 0 ? left : blocker(node.right!, P, I, o, d, self);
  }
  for (const t of node.tris) if (t !== self && hits(t, P, I, o, d)) return t;
  return -1;
}

const DIRS = Array.from({ length: 192 }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / 192, r = Math.sqrt(1 - y * y), a = i * Math.PI * (3 - Math.sqrt(5));
  return [Math.cos(a) * r, y, Math.sin(a) * r];
});
const SAMPLES = [[1 / 3, 1 / 3, 1 / 3], [0.92, 0.04, 0.04], [0.04, 0.92, 0.04], [0.04, 0.04, 0.92], [0.48, 0.48, 0.04], [0.04, 0.48, 0.48], [0.48, 0.04, 0.48]];

/** `last` retient, par direction, la face qui a arrêté le dernier rayon : voisine, elle arrête souvent le suivant. */
function visible(root: Node, P: ArrayLike<number>, I: ArrayLike<number>, t: number, last: Int32Array): boolean {
  const v = [0, 1, 2].map((c) => [0, 1, 2].map((k) => P[I[t * 3 + c]! * 3 + k]!));
  const e1 = [0, 1, 2].map((k) => v[1]![k]! - v[0]![k]!), e2 = [0, 1, 2].map((k) => v[2]![k]! - v[0]![k]!);
  const n = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
  const len = Math.hypot(...n);
  if (len < 1e-12) return false;
  for (const w of SAMPLES) {
    const o = [0, 1, 2].map((k) => w[0]! * v[0]![k]! + w[1]! * v[1]![k]! + w[2]! * v[2]![k]! + (n[k]! / len) * 2e-5);
    for (let i = 0; i < DIRS.length; i++) {
      const d = DIRS[i]!;
      if ((d[0]! * n[0]! + d[1]! * n[1]! + d[2]! * n[2]!) / len < 0.06) continue;
      const known = last[i]!;
      if (known >= 0 && known !== t && hits(known, P, I, o, d)) continue;
      const found = blocker(root, P, I, o, d, t);
      if (found < 0) return true;
      last[i] = found;
    }
  }
  return false;
}

/* ---------- Retrait ---------- */
export interface Range {
  from: number;
  to: number;
  /** Ce qui peut la cacher : elle-même, ou tout ce qui précède `to` (depuis `since`, pour ne pas chercher plus loin). */
  occluders: 'self' | 'all';
  since?: number;
}

/** Retire de `[from, to[` les triangles qu'aucun regard n'atteint. Traiter les plages de la fin vers le début. */
export function dropHidden(b: MeshBuilder, r: Range): { before: number; after: number } {
  const P = b.positions, I = b.indices;
  const root = bvh(P, I, range(r.occluders === 'self' ? r.from : (r.since ?? 0), r.to));
  const last = new Int32Array(DIRS.length).fill(-1);
  const kept = range(r.from, r.to).filter((t) => visible(root, P, I, t, last)).flatMap((t) => [I[t * 3]!, I[t * 3 + 1]!, I[t * 3 + 2]!]);
  const head = I.slice(0, r.from * 3), tail = I.slice(r.to * 3);
  I.length = 0;
  for (const part of [head, kept, tail]) for (const i of part) I.push(i);
  return { before: r.to - r.from, after: kept.length / 3 };
}

const range = (a: number, b: number): number[] => Array.from({ length: b - a }, (_, i) => a + i);

/** Retire les sommets dont plus aucun triangle ne se sert. */
export function compact(b: MeshBuilder): void {
  if (b.paint.length) while (b.paint.length < b.positions.length) b.paint.push(0);
  const to = new Map<number, number>();
  for (let i = 0; i < b.indices.length; i++) {
    const v = b.indices[i]!;
    if (!to.has(v)) to.set(v, to.size);
    b.indices[i] = to.get(v)!;
  }
  const keep = (a: number[], size: number) => {
    if (!a.length) return;
    const out = new Array<number>(to.size * size);
    for (const [v, w] of to) for (let k = 0; k < size; k++) out[w * size + k] = a[v * size + k]!;
    a.length = 0;
    for (const x of out) a.push(x);
  };
  keep(b.positions, 3);
  keep(b.normals, 3);
  keep(b.regions, 1);
  keep(b.paint, 3);
  keep(b.joints, 4);
  keep(b.weights, 4);
  keep(b.ao, 1);
}
