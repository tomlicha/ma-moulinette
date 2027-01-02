/**
 * La coupe en mèches : une calotte fine qui se fond dans la peau à la lisière, des mèches peignées depuis des racines
 * réparties sur le crâne et, pour la coureuse, la queue de cheval. Sous une coiffure (`gear`), tout est plaqué.
 * Repère de la tête (voir `head.ts`).
 */
import { Vector3 } from 'three';
import { REGION } from '../../src/render/core/asset-contract.ts';
import { FIGURE, type FaceShape } from './figure.ts';
import { DEFAULT_LINEAR, srgbToLinear } from './gltf.ts';
import { skinPaint, skinSdf, toWorld, type Frame } from './head.ts';
import { keys, MeshBuilder, smooth } from './mesh.ts';
import type { V3 } from './sdf.ts';

type Sdf = (x: number, y: number, z: number) => number;

const linear = (hex: number): V3 => [srgbToLinear(((hex >> 16) & 255) / 255), srgbToLinear(((hex >> 8) & 255) / 255), srgbToLinear((hex & 255) / 255)];
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];

/** Hauteur de la lisière selon l'angle autour de la tête (0 : le front, π : la nuque). */
const HAIRLINE = {
  m: keys([[0, 0.079], [0.45, 0.081], [0.62, 0.075], [0.86, 0.057], [1.02, 0.025], [1.12, -0.001], [1.38, 0.001], [1.5, 0.023], [1.78, 0.024], [2.02, 0.003], [2.4, -0.029], [Math.PI, -0.041]]),
  f: keys([[0, 0.078], [0.45, 0.078], [0.62, 0.072], [0.86, 0.056], [1.02, 0.031], [1.12, 0.009], [1.38, 0.011], [1.5, 0.023], [1.78, 0.024], [2.02, 0.001], [2.4, -0.035], [Math.PI, -0.047]]),
};
/** Milieu du crâne : les racines et la calotte rayonnent depuis ce point. */
const C = new Vector3(0, 0.025, 0.002);
/** Hauteur au-dessus de la peau sous une coiffure, en plus du millimètre de base. */
const FLAT = 0.0028;
/** Mèches posées sur le crâne. */
const STRANDS = 3900;
const STRAND_STEPS = 3;

/**
 * La queue de cheval : rayon de la gerbe, du nœud (0) à la pointe (1). `ponytailLine` écarte sa ligne d'autant.
 */
export const ponytailRadius = keys([[0, 0.009], [0.1, 0.019], [0.35, 0.029], [0.6, 0.027], [0.85, 0.018], [1, 0.004]]);

/** Pas de la grille où la distance à la peau est retenue. */
const GRID = 0.002;
const grids = new Map<FaceShape['head'], Map<number, number>>();

/**
 * `skinSdf` du visage `f`, lue dans une grille remplie au fil de l'eau et interpolée : les mèches la demandent des
 * millions de fois, toujours au ras du crâne (sans elle, une coupe prenait une demi-minute).
 */
function nearSkin(f: FaceShape): (p: Vector3) => number {
  const grid = grids.get(f.head) ?? new Map<number, number>();
  grids.set(f.head, grid);
  const corner = (i: number, j: number, k: number) => {
    const key = ((i + 512) * 1024 + (j + 512)) * 1024 + (k + 512);
    let v = grid.get(key);
    if (v === undefined) grid.set(key, (v = skinSdf(i * GRID, j * GRID, k * GRID, f)));
    return v;
  };
  return (p) => {
    const x = p.x / GRID, y = p.y / GRID, z = p.z / GRID;
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
    const u = x - i, v = y - j, w = z - k;
    const along = (dj: number, dk: number) => corner(i, j + dj, k + dk) * (1 - u) + corner(i + 1, j + dj, k + dk) * u;
    return (along(0, 0) * (1 - v) + along(1, 0) * v) * (1 - w) + (along(0, 1) * (1 - v) + along(1, 1) * v) * w;
  };
}

/**
 * Le dessin d'une coupe : la zone `hair` ajoutée à `b`. `tie` : la ligne de la queue de cheval (vide sans elle).
 * Rend le premier triangle des mèches. Avant lui, ce qui porte la coupe vue de loin (la calotte, le cœur de la queue
 * de cheval) : à garder entier, le modèle allégé retire les mèches.
 */
export function hairstyle(b: MeshBuilder, F: Frame, f: FaceShape, gear: Sdf | undefined, tie: V3[], headBone = 0): number {
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const jit = (a: number) => (rand() - 0.5) * 2 * a;
  const skin = { joints: [headBone], weights: [1] };
  const woman = f.head === 'f';
  const colour = linear(f.hairColour);
  const baseHair = DEFAULT_LINEAR[REGION.hair]!;
  const baseSkin = DEFAULT_LINEAR[REGION.skin]!;
  /** Peinture (écart à la teinte de la zone) d'une couleur linéaire. */
  const paintFor = (c: V3): V3 => [c[0] / baseHair[0]! - 1, c[1] / baseHair[1]! - 1, c[2] / baseHair[2]! - 1];
  const fleshAt = (p: Vector3): V3 => {
    const sp = skinPaint(p.x, p.y, p.z, f);
    return [baseSkin[0]! * (1 + sp[0]), baseSkin[1]! * (1 + sp[1]), baseSkin[2]! * (1 + sp[2])];
  };

  const line = HAIRLINE[f.head];
  const sdf = nearSkin(f);
  const normal = (p: Vector3) => {
    const e = 0.0025;
    return new Vector3(
      sdf(new Vector3(p.x + e, p.y, p.z)) - sdf(new Vector3(p.x - e, p.y, p.z)),
      sdf(new Vector3(p.x, p.y + e, p.z)) - sdf(new Vector3(p.x, p.y - e, p.z)),
      sdf(new Vector3(p.x, p.y, p.z + e)) - sdf(new Vector3(p.x, p.y, p.z - e)),
    ).normalize();
  };
  const surface = (d: Vector3) => {
    // La distance à la peau dit de combien avancer sans la traverser : quelques pas au lieu d'un par millimètre.
    let r = 0.16;
    let step = 0.001;
    for (let v = sdf(C.clone().addScaledVector(d, r)); r > 0.02 && v > 0; v = sdf(C.clone().addScaledVector(d, r))) {
      step = Math.max(0.001, v * 0.8);
      r -= step;
    }
    let lo = r;
    let hi = r + step;
    for (let i = 0; i < 14; i++) {
      const m = (lo + hi) / 2;
      if (sdf(C.clone().addScaledVector(d, m)) > 0) hi = m;
      else lo = m;
    }
    return C.clone().addScaledVector(d, lo);
  };
  /** Hauteur au-dessus de la lisière ; la femme a une mèche balayée. */
  const above = (p: Vector3) => {
    const signed = Math.atan2(p.x, p.z - 0.0082);
    const a = Math.abs(signed);
    let l = line(a);
    if (woman && a < 1.15) l -= 0.03 * smooth(0.55, -0.85, signed) * smooth(1.15, 0.7, a);
    return p.y - l;
  };
  const room = (p: Vector3) => (gear && gear(p.x, p.y, p.z) < 0 ? FLAT : 1);
  const vert = (p: Vector3, n: Vector3, paint: V3) => {
    const w = toWorld(F, [p.x, p.y, p.z]);
    return { p: w, n: toWorld(F, [p.x + n.x * 0.01, p.y + n.y * 0.01, p.z + n.z * 0.01]).sub(w).normalize(), region: REGION.hair, skin, paint };
  };
  const top = (p: Vector3) => smooth(0.07, 0.11, p.y);
  const front = (p: Vector3) => Math.exp(-(((p.x - 0.008) / 0.045) ** 2)) * smooth(0.04, 0.075, p.z) * smooth(0.075, 0.095, p.y);
  /** Épaisseur de la masse, à zéro sur la lisière. */
  const mass = (p: Vector3) => smooth(-0.001, 0.016, above(p)) * (woman ? 0.0075 + 0.009 * top(p) : 0.0028 + 0.0092 * top(p) + 0.009 * front(p));

  /* Fond : une calotte fine qui se fond dans la peau à la lisière. */
  const NP = 64;
  const NE = 17;
  const cap: Vector3[][] = [];
  for (let i = 0; i <= NP; i++) {
    const phi = (i / NP) * 2 * Math.PI - Math.PI;
    let lo = -0.9;
    let hi = 1.4;
    for (let k = 0; k < 20; k++) {
      const m = (lo + hi) / 2;
      const d = new Vector3(Math.sin(phi) * Math.cos(m), Math.sin(m), Math.cos(phi) * Math.cos(m));
      if (above(surface(d)) < -0.003) lo = m;
      else hi = m;
    }
    const e0 = (lo + hi) / 2;
    cap.push(Array.from({ length: NE + 1 }, (_, j) => {
      const e = e0 + (Math.PI / 2 - e0) * (j / NE) ** 1.25;
      return surface(new Vector3(Math.sin(phi) * Math.cos(e), Math.sin(e), Math.cos(phi) * Math.cos(e)));
    }));
  }
  const verts: ReturnType<typeof vert>[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= NP; i++)
    for (let j = 0; j <= NE; j++) {
      const s = cap[i]![j]!;
      const n = normal(s);
      const p = s.clone().addScaledVector(n, Math.min(mass(s) * 0.75, room(s)) + 0.0006);
      // La peau sous les premiers cheveux : lisière douce, grainée.
      const t = smooth(-0.006, 0.013, above(s) + jit(0.002));
      verts.push(vert(p, n, paintFor(mix(fleshAt(s), mul(colour, 0.78 + 0.12 * rand()), t))));
    }
  for (let i = 0; i < NP; i++)
    for (let j = 0; j < NE; j++) {
      const a = i * (NE + 1) + j;
      const c = a + NE + 1;
      idx.push(a, c, c + 1, a, c + 1, a + 1);
    }
  b.addMesh(verts, idx);
  if (tie.length) core(b, lineOf(tie), vert, paintFor(mul(colour, 0.95)));
  const strands = b.triangleCount;

  /** Une mèche : un ruban qui suit `path`, arrondi par ses normales, effilé. `fade` fond sa racine dans la peau. */
  const ribbon: Ribbon = (path, width, tone, { fade = 1, flesh = colour, glint, tilt = 0.16 } = {}) => {
    const vs: ReturnType<typeof vert>[] = [];
    const is: number[] = [];
    const last = path.length - 1;
    path.forEach(({ p, n }, k) => {
      const t = k / last;
      const tan = path[Math.min(last, k + 1)]!.p.clone().sub(path[Math.max(0, k - 1)]!.p).normalize();
      const side = n.clone().cross(tan).normalize();
      const w = width * (k === last ? 0.1 : Math.sin(Math.PI * (0.22 + 0.7 * t)) ** 0.6);
      const shine = glint ? glint(t) : 1 + 0.42 * Math.exp(-(((p.y - 0.098 + 0.25 * p.x * p.x) / 0.016) ** 2));
      const c = paintFor(mix(flesh, mul(colour, tone * shine * (0.86 + 0.22 * t)), fade));
      for (const s of [-1, 1]) vs.push(vert(p.clone().addScaledVector(side, (s * w) / 2), n.clone().addScaledVector(side, s * tilt).normalize(), c));
    });
    for (let k = 0; k < last; k++) {
      const a = k * 2;
      is.push(a, a + 3, a + 1, a, a + 2, a + 3);
    }
    b.addMesh(vs, is);
  };

  /** Le sens du peigne en un point. */
  const flow = (p: Vector3): Vector3 => {
    const back = smooth(-0.02, -0.07, p.z);
    const side = new Vector3(0, -0.45 - 0.55 * back, -1 + 0.85 * back);
    const parting = 0.032;
    const over = woman ? new Vector3(-0.35, -0.2, -1) : p.x > parting ? new Vector3(0.75, -0.15, -0.6) : new Vector3(-0.62, 0.05, -0.8);
    const d = side.lerp(over, top(p));
    if (woman) {
      const k = new Vector3(0, -0.02, -0.085).sub(p).normalize();
      d.normalize().lerp(k, 0.75 - 0.35 * smooth(0.04, 0.09, p.z));
    }
    return d.normalize();
  };

  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < STRANDS; i++) {
    const y = 1 - (2 * (i + 0.5)) / STRANDS;
    const r = Math.sqrt(1 - y * y);
    const a = i * golden;
    const d = new Vector3(Math.cos(a) * r + jit(0.02), y + jit(0.02), Math.sin(a) * r + jit(0.02)).normalize();
    if (d.y < -0.65) continue;
    let s = surface(d);
    const ab = above(s);
    if (ab < 0.0005) continue;
    const edge = smooth(0, 0.018, ab);
    const flesh = fleshAt(s);
    const t = top(s);
    const fr = front(s);
    // Devant l'oreille, des mèches courtes : les longues la barraient d'un fil.
    const nearEar = smooth(0.055, 0.07, Math.abs(s.x)) * smooth(0.05, 0.03, s.y) * smooth(-0.03, -0.01, s.z);
    const length = (woman ? (0.052 + 0.022 * t) * (1 - 0.65 * nearEar) : 0.015 + 0.032 * t + 0.016 * fr) * (0.55 + 0.45 * edge) * (0.8 + 0.4 * rand());
    const lift = (woman ? 0.0025 + 0.003 * t : 0.0012 + 0.0045 * t + 0.006 * fr) * edge * (0.7 + 0.6 * rand());
    const path: { p: Vector3; n: Vector3 }[] = [];
    const twist = jit(0.2);
    const root = s.clone();
    for (let k = 0; k <= STRAND_STEPS; k++) {
      const u = k / STRAND_STEPS;
      const n = normal(s);
      const h = Math.min(mass(s) * 0.75 + lift * Math.sin(Math.PI * Math.min(1, u * 0.8 + 0.08)) + 0.0004, room(s)) + 0.0009;
      path.push({ p: s.clone().addScaledVector(n, h), n });
      const dir = flow(s).applyAxisAngle(n, twist * (1 - u));
      dir.addScaledVector(n, -dir.dot(n)).normalize();
      s = s.clone().addScaledVector(dir, length / STRAND_STEPS);
      for (let it = 0; it < 3; it++) s.addScaledVector(normal(s), -Math.max(-0.003, Math.min(0.003, sdf(s))));
    }
    const streak = 1 + 0.17 * Math.sin((2 * Math.PI * (root.x + 0.55 * root.z)) / 0.019 + 2 * Math.sin(root.z * 55)) * top(root);
    ribbon(path, (woman ? 0.0056 : 0.0048) * (0.75 + 0.5 * rand()) * (0.35 + 0.65 * edge), (0.9 + 0.2 * rand()) * streak, { fade: 0.66 + 0.34 * smooth(0, 0.01, ab), flesh });
  }

  if (tie.length) ponytail(b, tie, { vert, ribbon, rand, jit });
  return strands;
}

/** Une mèche. `glint` : son éclat le long d'elle ; `tilt` : de combien ses bords se détournent, pour l'arrondir. */
type Ribbon = (path: { p: Vector3; n: Vector3 }[], width: number, tone: number, look?: { fade?: number; flesh?: V3; glint?: (t: number) => number; tilt?: number }) => void;

interface Brush {
  vert: (p: Vector3, n: Vector3, paint: V3) => Parameters<MeshBuilder['addMesh']>[0][number];
  ribbon: Ribbon;
  rand: () => number;
  jit: (a: number) => number;
}

/** La ligne de la queue de cheval : le point à `t` (0 : le nœud, 1 : la pointe) et le plan en travers d'elle. */
function lineOf(tie: V3[]) {
  const pts = tie.map((l) => new Vector3(...l));
  const at = (t: number) => {
    const x = Math.min(pts.length - 1.001, t * (pts.length - 1));
    const i = Math.floor(x);
    return pts[i]!.clone().lerp(pts[i + 1]!, x - i);
  };
  const across = (t: number) => {
    const tan = at(Math.min(1, t + 0.05)).sub(at(Math.max(0, t - 0.05))).normalize();
    const u = new Vector3(1, 0, 0);
    return { u, v: tan.clone().cross(u).normalize() };
  };
  return { pts, at, across };
}

/** La queue de cheval : des mèches en treize paquets autour de sa ligne, et son élastique. */
function ponytail(b: MeshBuilder, tie: V3[], { vert, ribbon, rand, jit }: Brush) {
  const { pts, at, across } = lineOf(tie);
  const CLUMPS = 13;
  const STEPS = 9;
  const clumps = Array.from({ length: CLUMPS }, (_, c) => ({
    a: (c / CLUMPS) * 2 * Math.PI + jit(0.25),
    depth: c < 5 ? 0.45 + 0.3 * rand() : 0.72 + 0.42 * rand(),
    end: 0.76 + 0.24 * rand(),
    wave: jit(0.7),
    phase: rand() * 6,
    tone: 0.72 + 0.62 * rand(),
  }));
  for (let i = 0; i < 340; i++) {
    const c = clumps[i % CLUMPS]!;
    const da = jit(0.34);
    const dd = jit(0.17);
    const t1 = c.end * (0.86 + 0.14 * rand());
    const path = Array.from({ length: STEPS + 1 }, (_, k) => {
      const t = (k / STEPS) * t1;
      const p = at(t);
      const { u, v } = across(t);
      // Vers la pointe, les cheveux d'un paquet se resserrent.
      const gather = 1 - 0.6 * smooth(0.45, 1, t / c.end);
      const th = c.a + c.wave * t + da * gather;
      const n = u.multiplyScalar(Math.cos(th)).addScaledVector(v, Math.sin(th));
      p.addScaledVector(n, ponytailRadius(t) * (c.depth + dd * gather) + 0.0025 * Math.sin(9 * t + c.phase) * t);
      return { p, n };
    });
    // L'éclat d'une queue de cheval : une bande là où elle se courbe, avant de tomber.
    ribbon(path, 0.0058 * (0.6 + 0.6 * rand()), c.tone * (0.85 + 0.3 * rand()), { glint: (u) => 1 + 0.9 * Math.exp(-(((u * t1 - 0.28) / 0.11) ** 2)), tilt: 0.55 });
  }
  const base = pts[1]!;
  const tan = at(0.15).sub(at(0)).normalize();
  const u = new Vector3(1, 0, 0);
  const v = tan.clone().cross(u).normalize();
  const vs: ReturnType<Brush['vert']>[] = [];
  const is: number[] = [];
  for (let k = 0; k <= 24; k++) {
    const th = (k / 24) * 2 * Math.PI;
    const n = u.clone().multiplyScalar(Math.cos(th)).addScaledVector(v, Math.sin(th));
    // Juste par-dessus les mèches, pour se voir tout autour.
    const p = base.clone().addScaledVector(n, ponytailRadius(1 / (pts.length - 1)) + 0.0016);
    for (const s of [-1, 1]) vs.push(vert(p.clone().addScaledVector(tan, s * 0.0035), n, [-0.8, -0.8, -0.8]));
  }
  for (let k = 0; k < 24; k++) is.push(k * 2, k * 2 + 3, k * 2 + 1, k * 2, k * 2 + 2, k * 2 + 3);
  b.addMesh(vs, is);
}

/** Le cœur de la queue de cheval, plein : entre les mèches, on ne voit pas à travers. */
function core(b: MeshBuilder, { at, across }: ReturnType<typeof lineOf>, vert: Brush['vert'], paint: V3) {
  const ROWS = 12;
  const SIDES = 10;
  const vs: ReturnType<Brush['vert']>[] = [];
  const is: number[] = [];
  for (let k = 0; k <= ROWS; k++) {
    const t = (k / ROWS) * 0.86;
    const { u, v } = across(t);
    const r = ponytailRadius(t) * 0.68 * (1 - smooth(0.6, 0.86, t));
    for (let j = 0; j <= SIDES; j++) {
      const th = (j / SIDES) * 2 * Math.PI;
      const n = u.clone().multiplyScalar(Math.cos(th)).addScaledVector(v, Math.sin(th));
      vs.push(vert(at(t).addScaledVector(n, r), n, paint));
    }
  }
  for (let k = 0; k < ROWS; k++)
    for (let j = 0; j < SIDES; j++) {
      const a = k * (SIDES + 1) + j;
      const c = a + SIDES + 1;
      is.push(a, a + 1, c + 1, a, c + 1, c);
    }
  b.addMesh(vs, is);
}

const cache = new Map<Sdf | undefined, Map<FaceShape['head'], V3[]>>();

/** Les sommets de la coupe du visage `f`, sans la queue de cheval, dans le repère de la tête : pour y ajuster une coiffure. */
export function hairPoints(f: FaceShape = FIGURE.m.face, gear?: Sdf): V3[] {
  const byHead = cache.get(gear) ?? new Map<FaceShape['head'], V3[]>();
  cache.set(gear, byHead);
  const known = byHead.get(f.head);
  if (known) return known;
  const b = new MeshBuilder();
  const origin = new Vector3();
  const flat: Frame = { origin, base: origin, left: new Vector3(1, 0, 0), axis: new Vector3(0, 1, 0), face: new Vector3(0, 0, 1) };
  const unit = toWorld(flat, [1, 0, 0]).x;
  hairstyle(b, flat, f, gear, []);
  const points = Array.from({ length: b.positions.length / 3 }, (_, i): V3 => [b.positions[i * 3]! / unit, b.positions[i * 3 + 1]! / unit, b.positions[i * 3 + 2]! / unit]);
  byHead.set(f.head, points);
  return points;
}
