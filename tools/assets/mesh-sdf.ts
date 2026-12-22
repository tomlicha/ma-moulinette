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

  /** Appelle `hit` pour chaque triangle dont la boîte coupe la droite (·, y, z), parallèle à x. */
  visitLine(y: number, z: number, hit: (t: number) => void) {
    const b = this.box;
    const stack: number[] = [0];
    while (stack.length) {
      const node = stack.pop()!;
      const o = node * 6;
      if (y < b[o + 1]! || y > b[o + 4]! || z < b[o + 2]! || z > b[o + 5]!) continue;
      const c = this.child[node]!;
      if (c < 0) {
        for (let i = this.start[node]!; i < this.start[node]! + this.count[node]!; i++) hit(this.order[i]!);
        continue;
      }
      stack.push(c, this.right[node]!);
    }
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

/**
 * Abscisses où la droite (·, y, z), parallèle à x, traverse les triangles : dans `out`, non triées. La droite est
 * décalée d'un rien hors des arêtes et des sommets, pour ne compter chaque traversée qu'une fois.
 */
function crossings(bvh: Bvh, p: Float32Array, idx: Uint32Array, y0: number, z0: number, out: number[]) {
  const y = y0 + 3.1e-9;
  const z = z0 + 1.7e-9;
  out.length = 0;
  bvh.visitLine(y, z, (t) => {
    const a = idx[t * 3]! * 3, b = idx[t * 3 + 1]! * 3, c = idx[t * 3 + 2]! * 3;
    const ay = p[a + 1]! - y, az = p[a + 2]! - z;
    const by = p[b + 1]! - y, bz = p[b + 2]! - z;
    const cy = p[c + 1]! - y, cz = p[c + 2]! - z;
    // Aires signées dans le plan (y, z) : la droite passe dans le triangle si elles ont toutes le même signe.
    const u = by * cz - bz * cy;
    const v = cy * az - cz * ay;
    const w = ay * bz - az * by;
    if (!((u > 0 && v > 0 && w > 0) || (u < 0 && v < 0 && w < 0))) return;
    const sum = u + v + w;
    out.push((u * p[a]! + v * p[b]! + w * p[c]!) / sum);
  });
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

/** Point de la surface le plus proche : les trois sommets de son triangle et leurs poids, et sa distance. */
export function nearestOnMesh(mesh: Mesh): (x: number, y: number, z: number) => { ids: [number, number, number]; weights: [number, number, number]; distance: number } {
  const bvh = new Bvh(mesh.positions, mesh.indices);
  const hit = new Float64Array(6);
  return (x, y, z) => {
    const t = bvh.nearest(x, y, z, Infinity, hit);
    const id = (k: number) => mesh.indices[t * 3 + k]!;
    return { ids: [id(0), id(1), id(2)], weights: [hit[3]!, hit[4]!, hit[5]!], distance: Math.hypot(x - hit[0]!, y - hit[1]!, z - hit[2]!) };
  };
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

/**
 * Le maillage sans ses triangles retournés contre au moins deux de leurs trois voisins : les fines bandes d'un pli
 * (deux rangées de cage croisées par l'ajustement). Le plus proche de points loin sous la surface, un tel triangle les
 * signait dehors ; sans lui, il reste un trou plus fin qu'un pas de grille, sans effet sur la distance.
 */
function withoutFlips(m: Mesh): Mesh {
  const p = m.positions;
  const I = m.indices;
  const nt = I.length / 3;
  const normal = new Float64Array(I.length);
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3]! * 3, b = I[t * 3 + 1]! * 3, c = I[t * 3 + 2]! * 3;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!;
    const vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    normal[t * 3] = nx / l;
    normal[t * 3 + 1] = ny / l;
    normal[t * 3 + 2] = nz / l;
  }
  const nv = p.length / 3;
  const first = new Map<number, number>();
  const opposed = new Uint8Array(nt);
  for (let t = 0; t < nt; t++)
    for (let k = 0; k < 3; k++) {
      const i0 = I[t * 3 + k]!, i1 = I[t * 3 + ((k + 1) % 3)]!;
      const key = Math.min(i0, i1) * nv + Math.max(i0, i1);
      const o = first.get(key);
      if (o === undefined) {
        first.set(key, t);
        continue;
      }
      if (normal[t * 3]! * normal[o * 3]! + normal[t * 3 + 1]! * normal[o * 3 + 1]! + normal[t * 3 + 2]! * normal[o * 3 + 2]! < -0.5) {
        opposed[t]!++;
        opposed[o]!++;
      }
    }
  if (!opposed.some((n) => n >= 2)) return m;
  const kept: number[] = [];
  for (let t = 0; t < nt; t++) if (opposed[t]! < 2) kept.push(I[t * 3]!, I[t * 3 + 1]!, I[t * 3 + 2]!);
  return { positions: p, indices: new Uint32Array(kept) };
}

export interface MeshSdfOptions {
  /** Demi-épaisseur de la bande calculée exactement sur la grille fine (m). */
  band?: number;
  /**
   * Hors de la bande, interpole la grille grossière par une courbe (Catmull-Rom) au lieu de lignes droites : la pente
   * de la distance n'y casse plus à chaque face de la grille. Utile quand un fondu lit la distance loin de la surface.
   */
  smooth?: boolean;
  /**
   * Signe par parité : dedans si une droite parallèle à x traverse la surface un nombre impair de fois avant le point.
   * Juste même là où la surface se replie (un pli, une plaque retournée), où les pseudo-normales se trompent.
   */
  parity?: boolean;
}

/** Poids de Catmull-Rom des quatre points autour de `u` ∈ [0, 1] (entre le deuxième et le troisième). */
const catmullRom = (u: number): [number, number, number, number] => {
  const u2 = u * u, u3 = u2 * u;
  return [(-u3 + 2 * u2 - u) / 2, (3 * u3 - 5 * u2 + 2) / 2, (-3 * u3 + 4 * u2 + u) / 2, (u3 - u2) / 2];
};

/**
 * Distance signée à la surface fermée `mesh`, sur la boîte [`lo`, `hi`] au pas `h`. Hors de la boîte : la valeur
 * du bord plus la distance à la boîte.
 */
export function meshSdf(input: Mesh, lo: V3, hi: V3, h: number, opts: MeshSdfOptions = {}): (x: number, y: number, z: number) => number {
  const band = opts.band ?? 0.006;
  // Par parité, la surface doit rester fermée : pas de triangle ôté.
  const mesh = opts.parity ? input : withoutFlips(input);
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
  // Par parité : pour chaque droite de la grille fine parallèle à x, les points dedans (traversées impaires avant eux).
  let inside: Uint8Array | undefined;
  if (opts.parity) {
    inside = new Uint8Array(n[0] * n[1] * n[2]);
    const xs: number[] = [];
    for (let k = 0; k < n[2]; k++)
      for (let j = 0; j < n[1]; j++) {
        crossings(bvh, mesh.positions, mesh.indices, lo[1] + j * h, lo[2] + k * h, xs);
        if (!xs.length) continue;
        xs.sort((a, b) => a - b);
        let c = 0;
        for (let i = 0; i < n[0]; i++) {
          const x = lo[0] + i * h;
          while (c < xs.length && xs[c]! < x) c++;
          if (c % 2) inside[(k * n[1] + j) * n[0] + i] = 1;
        }
      }
  }
  /** `d` signée par parité au point fin (i, j, k), si l'option la demande. */
  const signed = (d: number, i: number, j: number, k: number) => (inside ? (inside[(k * n[1] + j) * n[0] + i] ? -Math.abs(d) : Math.abs(d)) : d);
  const coarse = new Float32Array(nc[0] * nc[1] * nc[2]);
  for (let k = 0; k < nc[2]; k++)
    for (let j = 0; j < nc[1]; j++)
      for (let i = 0; i < nc[0]; i++) coarse[(k * nc[1] + j) * nc[0] + i] = signed(exact(lo[0] + i * H, lo[1] + j * H, lo[2] + k * H), i * C, j * C, k * C);

  const W = Array.from({ length: C + 1 }, (_, f) => catmullRom(f / C));
  const cAt = (i: number, j: number, k: number) =>
    coarse[(Math.min(Math.max(k, 0), nc[2] - 1) * nc[1] + Math.min(Math.max(j, 0), nc[1] - 1)) * nc[0] + Math.min(Math.max(i, 0), nc[0] - 1)]!;
  /** Lecture lisse de la grille grossière, dans la cellule (ci, cj, ck), au point fin (fi, fj, fk). */
  const cubic = (ci: number, cj: number, ck: number, fi: number, fj: number, fk: number) => {
    const wx = W[fi]!, wy = W[fj]!, wz = W[fk]!;
    let d = 0;
    for (let c = 0; c < 4; c++)
      for (let b = 0; b < 4; b++) {
        const wyz = wy[b]! * wz[c]!;
        if (wyz === 0) continue;
        for (let a = 0; a < 4; a++) if (wx[a]) d += wx[a]! * wyz * cAt(ci - 1 + a, cj - 1 + b, ck - 1 + c);
      }
    return d;
  };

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
              let d = opts.smooth ? cubic(ci, cj, ck, fi, fj, fk) : interp;
              if (isNear) {
                const e = signed(exact(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h, maxD2), i, j, k);
                if (!Number.isNaN(e)) {
                  // Lisse : de la valeur exacte à la courbe sur un pas grossier après la bande, sans cassure entre les deux.
                  const t = opts.smooth ? Math.min(1, Math.max(0, (Math.abs(e) - band) / H)) : 0;
                  d = e + (d - e) * t * t * (3 - 2 * t);
                }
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
