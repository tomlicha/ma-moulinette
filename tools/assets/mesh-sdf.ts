/**
 * Distance signée à une surface triangulée fermée (une cage subdivisée, voir `cage.ts`), pour la fondre dans les
 * surfaces implicites du corps (`sdf.ts`).
 *
 * Elle est calculée une fois sur une grille, puis lue par interpolation trilinéaire : exacte sur une grille grossière
 * (4 pas) partout, et sur la grille fine dans une bande autour de la surface ; ailleurs, la grille fine reprend la
 * grossière, assez juste pour les fusions larges. Le signe vient de la pseudo-normale au point le plus proche
 * (Bærentzen et Aanæs) : normale de la face, somme des deux faces d'une arête, ou normale d'un sommet pondérée par
 * l'angle. Elle ne se trompe pas même sur un pli serré de cage, où la normale lissée (pondérée par l'aire) penchait vers
 * la plus grande face et retournait le signe d'un point de grille : une tache sur la peau, d'un seul côté du nez.
 */
import type { V3 } from './cage.ts';

interface Mesh {
  positions: Float32Array;
  indices: Uint32Array;
}

/** Arbre de boîtes des triangles, pour trouver vite le plus proche. */
class Bvh {
  private readonly box: Float64Array; // 6 par nœud
  private readonly child: Int32Array; // enfant gauche, ou -1 pour une feuille
  private readonly right: Int32Array;
  private readonly start: Int32Array;
  private readonly count: Int32Array;
  readonly order: Uint32Array;
  private nodes = 0;
  private readonly p: Float32Array;
  private readonly idx: Uint32Array;

  constructor(p: Float32Array, idx: Uint32Array) {
    this.p = p;
    this.idx = idx;
    const n = idx.length / 3;
    this.order = Uint32Array.from({ length: n }, (_, i) => i);
    const cap = 2 * n + 1;
    this.box = new Float64Array(cap * 6);
    this.child = new Int32Array(cap).fill(-1);
    this.right = new Int32Array(cap).fill(-1);
    this.start = new Int32Array(cap);
    this.count = new Int32Array(cap);
    const cen = new Float64Array(n * 3);
    for (let t = 0; t < n; t++)
      for (let a = 0; a < 3; a++) cen[t * 3 + a] = (p[idx[t * 3]! * 3 + a]! + p[idx[t * 3 + 1]! * 3 + a]! + p[idx[t * 3 + 2]! * 3 + a]!) / 3;
    this.build(0, n, cen);
  }

  private build(s: number, e: number, cen: Float64Array): number {
    const node = this.nodes++;
    const b = this.box;
    const o = node * 6;
    b[o] = b[o + 1] = b[o + 2] = Infinity;
    b[o + 3] = b[o + 4] = b[o + 5] = -Infinity;
    for (let i = s; i < e; i++) {
      const t = this.order[i]!;
      for (let k = 0; k < 3; k++) {
        const v = this.idx[t * 3 + k]! * 3;
        for (let a = 0; a < 3; a++) {
          b[o + a] = Math.min(b[o + a]!, this.p[v + a]!);
          b[o + 3 + a] = Math.max(b[o + 3 + a]!, this.p[v + a]!);
        }
      }
    }
    if (e - s <= 4) {
      this.start[node] = s;
      this.count[node] = e - s;
      return node;
    }
    const ext = [b[o + 3]! - b[o]!, b[o + 4]! - b[o + 1]!, b[o + 5]! - b[o + 2]!];
    const axis = ext[0]! >= ext[1]! && ext[0]! >= ext[2]! ? 0 : ext[1]! >= ext[2]! ? 1 : 2;
    const part = Array.from(this.order.subarray(s, e)).sort((a, c) => cen[a * 3 + axis]! - cen[c * 3 + axis]!);
    this.order.set(part, s);
    const m = (s + e) >> 1;
    this.child[node] = this.build(s, m, cen);
    this.right[node] = this.build(m, e, cen);
    return node;
  }

  private boxD2(node: number, x: number, y: number, z: number) {
    const b = this.box;
    const o = node * 6;
    const dx = Math.max(b[o]! - x, 0, x - b[o + 3]!);
    const dy = Math.max(b[o + 1]! - y, 0, y - b[o + 4]!);
    const dz = Math.max(b[o + 2]! - z, 0, z - b[o + 5]!);
    return dx * dx + dy * dy + dz * dz;
  }

  /** Triangle le plus proche dans `maxD2` : son numéro, le point et ses coordonnées barycentriques dans `out`. */
  nearest(x: number, y: number, z: number, maxD2: number, out: Float64Array): number {
    let best = maxD2;
    let bestT = -1;
    const stack: number[] = [0];
    const q = out;
    const tmp = new Float64Array(6);
    while (stack.length) {
      const node = stack.pop()!;
      if (this.boxD2(node, x, y, z) >= best) continue;
      const c = this.child[node]!;
      if (c < 0) {
        for (let i = this.start[node]!; i < this.start[node]! + this.count[node]!; i++) {
          const t = this.order[i]!;
          const d2 = closest(this.p, this.idx, t, x, y, z, tmp);
          if (d2 < best) {
            best = d2;
            bestT = t;
            q.set(tmp);
          }
        }
        continue;
      }
      const r = this.right[node]!;
      const dl = this.boxD2(c, x, y, z);
      const dr = this.boxD2(r, x, y, z);
      if (dl < dr) stack.push(r, c);
      else stack.push(c, r);
    }
    return bestT;
  }
}

/** Point du triangle `t` le plus proche de (x, y, z) : distance au carré ; `out` = point (3) puis barycentriques (3). */
function closest(p: Float32Array, idx: Uint32Array, t: number, x: number, y: number, z: number, out: Float64Array): number {
  const ia = idx[t * 3]! * 3;
  const ib = idx[t * 3 + 1]! * 3;
  const ic = idx[t * 3 + 2]! * 3;
  const ax = p[ia]!, ay = p[ia + 1]!, az = p[ia + 2]!;
  const abx = p[ib]! - ax, aby = p[ib + 1]! - ay, abz = p[ib + 2]! - az;
  const acx = p[ic]! - ax, acy = p[ic + 1]! - ay, acz = p[ic + 2]! - az;
  const apx = x - ax, apy = y - ay, apz = z - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  let u: number, v: number, w: number; // poids de a, b, c
  if (d1 <= 0 && d2 <= 0) [u, v, w] = [1, 0, 0];
  else {
    const bpx = x - p[ib]!, bpy = y - p[ib + 1]!, bpz = z - p[ib + 2]!;
    const d3 = abx * bpx + aby * bpy + abz * bpz;
    const d4 = acx * bpx + acy * bpy + acz * bpz;
    const cpx = x - p[ic]!, cpy = y - p[ic + 1]!, cpz = z - p[ic + 2]!;
    const d5 = abx * cpx + aby * cpy + abz * cpz;
    const d6 = acx * cpx + acy * cpy + acz * cpz;
    const vc = d1 * d4 - d3 * d2;
    const vb = d5 * d2 - d1 * d6;
    const va = d3 * d6 - d5 * d4;
    if (d3 >= 0 && d4 <= d3) [u, v, w] = [0, 1, 0];
    else if (d6 >= 0 && d5 <= d6) [u, v, w] = [0, 0, 1];
    else if (vc <= 0 && d1 >= 0 && d3 <= 0) {
      const s = d1 / (d1 - d3);
      [u, v, w] = [1 - s, s, 0];
    } else if (vb <= 0 && d2 >= 0 && d6 <= 0) {
      const s = d2 / (d2 - d6);
      [u, v, w] = [1 - s, 0, s];
    } else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
      const s = (d4 - d3) / (d4 - d3 + (d5 - d6));
      [u, v, w] = [0, 1 - s, s];
    } else {
      const den = 1 / (va + vb + vc);
      v = vb * den;
      w = vc * den;
      u = 1 - v - w;
    }
  }
  const qx = ax + abx * v + acx * w;
  const qy = ay + aby * v + acy * w;
  const qz = az + abz * v + acz * w;
  out[0] = qx;
  out[1] = qy;
  out[2] = qz;
  out[3] = u;
  out[4] = v;
  out[5] = w;
  return (x - qx) ** 2 + (y - qy) ** 2 + (z - qz) ** 2;
}

/** Pseudo-normales : par face (unitaire), par sommet (pondérée par l'angle) et par arête (somme de ses deux faces). */
function pseudoNormals(m: Mesh) {
  const p = m.positions;
  const I = m.indices;
  const nv = p.length / 3;
  const face = new Float64Array(I.length);
  const vertex = new Float64Array(p.length);
  const edge = new Map<number, [number, number, number]>();
  for (let t = 0; t < I.length; t += 3) {
    const ids = [I[t]!, I[t + 1]!, I[t + 2]!];
    const q = ids.map((i) => [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!]);
    const u = [0, 1, 2].map((a) => q[1]![a]! - q[0]![a]!);
    const v = [0, 1, 2].map((a) => q[2]![a]! - q[0]![a]!);
    let n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    const l = Math.hypot(...n);
    if (l === 0) continue;
    n = n.map((c) => c / l);
    face.set(n, t);
    for (let k = 0; k < 3; k++) {
      const o = q[k]!, a = q[(k + 1) % 3]!, b = q[(k + 2) % 3]!;
      const ea = [0, 1, 2].map((c) => a[c]! - o[c]!), eb = [0, 1, 2].map((c) => b[c]! - o[c]!);
      const cos = (ea[0]! * eb[0]! + ea[1]! * eb[1]! + ea[2]! * eb[2]!) / (Math.hypot(...ea) * Math.hypot(...eb) || 1);
      const angle = Math.acos(Math.min(1, Math.max(-1, cos)));
      for (let c = 0; c < 3; c++) vertex[ids[k]! * 3 + c] += angle * n[c]!;
      const i0 = ids[k]!, i1 = ids[(k + 1) % 3]!;
      const key = Math.min(i0, i1) * nv + Math.max(i0, i1);
      const e = edge.get(key);
      if (e) for (let c = 0; c < 3; c++) e[c] += n[c]!;
      else edge.set(key, [n[0]!, n[1]!, n[2]!]);
    }
  }
  return { face, vertex, edge, nv };
}

export interface MeshSdfOptions {
  /** Demi-épaisseur de la bande calculée exactement sur la grille fine (m). */
  band?: number;
}

/**
 * Distance signée à la surface fermée `mesh`, sur la boîte [`lo`, `hi`] au pas `h`. Hors de la boîte : la valeur
 * du bord plus la distance à la boîte.
 */
export function meshSdf(mesh: Mesh, lo: V3, hi: V3, h: number, opts: MeshSdfOptions = {}): (x: number, y: number, z: number) => number {
  const band = opts.band ?? 0.006;
  const bvh = new Bvh(mesh.positions, mesh.indices);
  const pn = pseudoNormals(mesh);
  const hit = new Float64Array(6);
  const exact = (x: number, y: number, z: number, maxD2 = Infinity): number => {
    const t = bvh.nearest(x, y, z, maxD2, hit);
    if (t < 0) return NaN;
    // Région du point le plus proche, d'après ses poids : dans la face, sur une arête (un poids nul) ou un sommet.
    const on = [0, 1, 2].filter((k) => hit[3 + k]! > 0);
    let n: ArrayLike<number> = pn.face.subarray(t * 3, t * 3 + 3);
    if (on.length === 1) {
      const v = mesh.indices[t * 3 + on[0]!]! * 3;
      n = pn.vertex.subarray(v, v + 3);
    } else if (on.length === 2) {
      const a = mesh.indices[t * 3 + on[0]!]!, b = mesh.indices[t * 3 + on[1]!]!;
      n = pn.edge.get(Math.min(a, b) * pn.nv + Math.max(a, b)) ?? n;
    }
    const nx = n[0]!, ny = n[1]!, nz = n[2]!;
    const dx = x - hit[0]!, dy = y - hit[1]!, dz = z - hit[2]!;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    return dx * nx + dy * ny + dz * nz >= 0 ? d : -d;
  };

  const C = 4; // pas grossier = C pas fins
  const n = [0, 1, 2].map((a) => Math.ceil((hi[a]! - lo[a]!) / h / C) * C + 1) as V3;
  const nc = n.map((v) => (v - 1) / C + 1) as V3;
  const H = h * C;
  const coarse = new Float32Array(nc[0] * nc[1] * nc[2]);
  for (let k = 0; k < nc[2]; k++)
    for (let j = 0; j < nc[1]; j++)
      for (let i = 0; i < nc[0]; i++) coarse[(k * nc[1] + j) * nc[0] + i] = exact(lo[0] + i * H, lo[1] + j * H, lo[2] + k * H);

  const fine = new Float32Array(n[0] * n[1] * n[2]);
  const near = band + H * Math.sqrt(3);
  const maxD2 = (band + 2 * H) ** 2;
  for (let ck = 0; ck + 1 < nc[2]; ck++)
    for (let cj = 0; cj + 1 < nc[1]; cj++)
      for (let ci = 0; ci + 1 < nc[0]; ci++) {
        const c = (di: number, dj: number, dk: number) => coarse[((ck + dk) * nc[1] + cj + dj) * nc[0] + ci + di]!;
        const corners = [c(0, 0, 0), c(1, 0, 0), c(0, 1, 0), c(1, 1, 0), c(0, 0, 1), c(1, 0, 1), c(0, 1, 1), c(1, 1, 1)];
        const isNear = Math.min(...corners.map(Math.abs)) < near;
        for (let fk = 0; fk <= C; fk++)
          for (let fj = 0; fj <= C; fj++)
            for (let fi = 0; fi <= C; fi++) {
              const i = ci * C + fi;
              const j = cj * C + fj;
              const k = ck * C + fk;
              const u = fi / C, v = fj / C, w = fk / C;
              const interp =
                (1 - w) * ((1 - v) * ((1 - u) * corners[0]! + u * corners[1]!) + v * ((1 - u) * corners[2]! + u * corners[3]!)) +
                w * ((1 - v) * ((1 - u) * corners[4]! + u * corners[5]!) + v * ((1 - u) * corners[6]! + u * corners[7]!));
              let d = interp;
              if (isNear) {
                const e = exact(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h, maxD2);
                if (!Number.isNaN(e)) d = e;
              }
              fine[(k * n[1] + j) * n[0] + i] = d;
            }
      }

  const at = (i: number, j: number, k: number) => fine[(k * n[1] + j) * n[0] + i]!;
  return (x, y, z) => {
    const cx = Math.min(Math.max(x, lo[0]), lo[0] + (n[0] - 1) * h);
    const cy = Math.min(Math.max(y, lo[1]), lo[1] + (n[1] - 1) * h);
    const cz = Math.min(Math.max(z, lo[2]), lo[2] + (n[2] - 1) * h);
    const out = Math.hypot(x - cx, y - cy, z - cz);
    const fx = (cx - lo[0]) / h, fy = (cy - lo[1]) / h, fz = (cz - lo[2]) / h;
    const i = Math.min(Math.floor(fx), n[0] - 2), j = Math.min(Math.floor(fy), n[1] - 2), k = Math.min(Math.floor(fz), n[2] - 2);
    const u = fx - i, v = fy - j, w = fz - k;
    const d =
      (1 - w) * ((1 - v) * ((1 - u) * at(i, j, k) + u * at(i + 1, j, k)) + v * ((1 - u) * at(i, j + 1, k) + u * at(i + 1, j + 1, k))) +
      w * ((1 - v) * ((1 - u) * at(i, j, k + 1) + u * at(i + 1, j, k + 1)) + v * ((1 - u) * at(i, j + 1, k + 1) + u * at(i + 1, j + 1, k + 1)));
    return d + out;
  };
}
