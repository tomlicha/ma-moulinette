/**
 * Cage lissée : un maillage grossier de quadrilatères, placé à la main sur les plans d'une forme (visage, buste),
 * puis subdivisé par Catmull-Clark. La surface obtenue est lisse par construction : pas de bosses de volumes fondus,
 * et le caractère se règle en déplaçant quelques points.
 *
 * Une cage se décrit par sa moitié gauche (x ≥ 0), en rangées du bas vers le haut et en colonnes de l'avant (sur le
 * plan x = 0) vers l'arrière (de nouveau sur x = 0) : `gridCage` la complète par symétrie et la ferme.
 */
export type V3 = [number, number, number];

export interface Cage {
  points: V3[];
  /** Polygones (indices dans `points`), dans l'ordre trigonométrique vus de l'extérieur. */
  faces: number[][];
}

/**
 * Cage fermée d'après sa demi-grille : `half[row][col]`, rangées du bas vers le haut, colonnes de l'avant (x = 0) vers
 * l'arrière (x = 0) en passant par x > 0. Les rangées deviennent des anneaux, fermés en bas et en haut par une face.
 */
export function gridCage(half: V3[][]): Cage {
  const cols = half[0]!.length;
  const ring = 2 * (cols - 1);
  const points: V3[] = [];
  for (const row of half) {
    if (row.length !== cols) throw new Error('gridCage : rangées de longueurs différentes');
    for (let c = 0; c < cols; c++) {
      const [x, y, z] = row[c]!;
      points.push([c === 0 || c === cols - 1 ? 0 : x, y, z]);
    }
    for (let c = cols - 2; c >= 1; c--) {
      const [x, y, z] = row[c]!;
      points.push([-x, y, z]);
    }
  }
  const at = (r: number, k: number) => r * ring + (k % ring);
  const faces: number[][] = [];
  for (let r = 0; r + 1 < half.length; r++) for (let k = 0; k < ring; k++) faces.push([at(r, k), at(r, k + 1), at(r + 1, k + 1), at(r + 1, k)]);
  const bottom = Array.from({ length: ring }, (_, k) => at(0, k)).reverse();
  const top = Array.from({ length: ring }, (_, k) => at(half.length - 1, k));
  faces.push(bottom, top);
  const cage = { points, faces };
  // Le sens des anneaux dépend du repère : on retourne tout si les normales rentrent.
  if (signedVolume(triangles(cage)) < 0) for (const f of faces) f.reverse();
  return cage;
}

const edgeKey = (a: number, b: number) => (a < b ? a * 0x100000 + b : b * 0x100000 + a);

/** Un niveau de Catmull-Clark. */
function step(cage: Cage): Cage {
  const { points, faces } = cage;
  const n = points.length;
  const facePts: V3[] = faces.map((f) => {
    const c: V3 = [0, 0, 0];
    for (const i of f) for (let a = 0; a < 3; a++) c[a] += points[i]![a]! / f.length;
    return c;
  });
  // Arêtes : leurs deux bouts et les faces qui les portent.
  const edges = new Map<number, { a: number; b: number; faces: number[]; index: number }>();
  faces.forEach((f, fi) => {
    for (let i = 0; i < f.length; i++) {
      const a = f[i]!;
      const b = f[(i + 1) % f.length]!;
      const k = edgeKey(a, b);
      let e = edges.get(k);
      if (!e) edges.set(k, (e = { a, b, faces: [], index: 0 }));
      e.faces.push(fi);
    }
  });
  const out: V3[] = [];
  // Sommets d'origine repositionnés.
  const faceSum = Array.from({ length: n }, (): V3 => [0, 0, 0]);
  const faceCount = new Array<number>(n).fill(0);
  const midSum = Array.from({ length: n }, (): V3 => [0, 0, 0]);
  const valence = new Array<number>(n).fill(0);
  faces.forEach((f, fi) => {
    for (const i of f) {
      for (let a = 0; a < 3; a++) faceSum[i]![a] += facePts[fi]![a]!;
      faceCount[i]!++;
    }
  });
  for (const e of edges.values())
    for (const v of [e.a, e.b]) {
      for (let a = 0; a < 3; a++) midSum[v]![a] += (points[e.a]![a]! + points[e.b]![a]!) / 2;
      valence[v]!++;
    }
  for (let i = 0; i < n; i++) {
    const k = valence[i]!;
    const p = points[i]!;
    const q: V3 = [0, 0, 0];
    for (let a = 0; a < 3; a++) q[a] = (faceSum[i]![a]! / faceCount[i]! + (2 * midSum[i]![a]!) / k + (k - 3) * p[a]!) / k;
    out.push(q);
  }
  const faceBase = out.length;
  out.push(...facePts);
  for (const e of edges.values()) {
    const q: V3 = [0, 0, 0];
    const pa = points[e.a]!;
    const pb = points[e.b]!;
    if (e.faces.length === 2) {
      const f1 = facePts[e.faces[0]!]!;
      const f2 = facePts[e.faces[1]!]!;
      for (let a = 0; a < 3; a++) q[a] = (pa[a]! + pb[a]! + f1[a]! + f2[a]!) / 4;
    } else for (let a = 0; a < 3; a++) q[a] = (pa[a]! + pb[a]!) / 2;
    e.index = out.length;
    out.push(q);
  }
  const mid = (a: number, b: number) => edges.get(edgeKey(a, b))!.index;
  const next: number[][] = [];
  faces.forEach((f, fi) => {
    for (let i = 0; i < f.length; i++) {
      const prev = f[(i + f.length - 1) % f.length]!;
      const v = f[i]!;
      const nxt = f[(i + 1) % f.length]!;
      next.push([v, mid(v, nxt), faceBase + fi, mid(prev, v)]);
    }
  });
  return { points: out, faces: next };
}

/** `levels` niveaux de Catmull-Clark : après le premier, toutes les faces sont des quadrilatères. */
export function subdivide(cage: Cage, levels: number): Cage {
  let c = cage;
  for (let i = 0; i < levels; i++) c = step(c);
  return c;
}

/** Triangles de la cage (éventail par face). */
export function triangles(cage: Cage): { positions: Float32Array; indices: Uint32Array } {
  const positions = new Float32Array(cage.points.length * 3);
  cage.points.forEach((p, i) => positions.set(p, i * 3));
  const idx: number[] = [];
  for (const f of cage.faces) for (let i = 1; i + 1 < f.length; i++) idx.push(f[0]!, f[i]!, f[i + 1]!);
  return { positions, indices: new Uint32Array(idx) };
}

/** Volume signé d'une surface triangulée fermée : positif si les normales sortent. */
export function signedVolume(m: { positions: Float32Array; indices: Uint32Array }) {
  const p = m.positions;
  let v = 0;
  for (let i = 0; i < m.indices.length; i += 3) {
    const a = m.indices[i]! * 3;
    const b = m.indices[i + 1]! * 3;
    const c = m.indices[i + 2]! * 3;
    v += p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) - p[a + 1]! * (p[b]! * p[c + 2]! - p[b + 2]! * p[c]!) + p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!);
  }
  return v / 6;
}

/**
 * Cage dont la surface lissée passe par ses propres points : on les donne **sur** la forme voulue (cotes mesurables),
 * et la cage est poussée vers l'extérieur jusqu'à ce que la surface subdivisée les atteigne. Après `levels` niveaux,
 * les premiers sommets du maillage sont ceux de la cage, à leur place sur la surface.
 */
export function fitCage(targets: Cage, levels = 3, iterations = 40): Cage {
  const n = targets.points.length;
  const cage: Cage = { points: targets.points.map((p): V3 => [...p]), faces: targets.faces };
  for (let it = 0; it < iterations; it++) {
    const s = subdivide(cage, levels).points;
    let worst = 0;
    for (let i = 0; i < n; i++)
      for (let a = 0; a < 3; a++) {
        const e = targets.points[i]![a]! - s[i]![a]!;
        cage.points[i]![a] += e;
        worst = Math.max(worst, Math.abs(e));
      }
    if (worst < 1e-6) break;
  }
  return cage;
}
