/** Essai (jetable) : cheveux en mèches. Repère de la tête. */
import { Vector3 } from 'three';
import { REGION, REGION_NAMES } from '../../../src/render/core/asset-contract.ts';
import type { FaceShape } from '../../assets/figure.ts';
import { DEFAULT_LINEAR, srgbToLinear } from '../../assets/gltf.ts';
import type { MeshBuilder } from '../../assets/mesh.ts';
import { skinSdf, skinPaint, toWorld, type Frame } from './head-proto.ts';
import { sm, curve1, q, type V } from './kit.ts';

type Sdf = (x: number, y: number, z: number) => number;
const skin = { joints: [0], weights: [1] };

let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const jit = (a: number) => (rand() - 0.5) * 2 * a;

const linear = (hex: number): V => [srgbToLinear(((hex >> 16) & 255) / 255), srgbToLinear(((hex >> 8) & 255) / 255), srgbToLinear((hex & 255) / 255)];
const baseHair = DEFAULT_LINEAR[REGION.hair]! as number[];
const baseSkin = DEFAULT_LINEAR[REGION_NAMES.indexOf('skin')]! as number[];
/** Peinture (écart à la teinte de la zone) d'une couleur linéaire. */
const paintFor = (c: V): V => [c[0] / baseHair[0]! - 1, c[1] / baseHair[1]! - 1, c[2] / baseHair[2]! - 1];
const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];

const HAIRLINE = {
  m: curve1([[0, 0.079], [0.45, 0.081], [0.62, 0.075], [0.86, 0.057], [1.02, 0.025], [1.12, -0.001], [1.38, 0.001], [1.5, 0.023], [1.78, 0.024], [2.02, 0.003], [2.4, -0.029], [Math.PI, -0.041]]),
  f: curve1([[0, 0.078], [0.45, 0.078], [0.62, 0.072], [0.86, 0.056], [1.02, 0.031], [1.12, 0.009], [1.38, 0.011], [1.5, 0.023], [1.78, 0.024], [2.02, 0.001], [2.4, -0.035], [Math.PI, -0.047]]),
};
const C = new Vector3(0, 0.025, 0.002);

export function hairstyle(b: MeshBuilder, F: Frame, f: FaceShape, gear: Sdf | undefined, tie: V[]): void {
  seed = 7;
  const woman = f.head === 'f';
  const colour = linear(woman ? 0x4e2d1a : 0x3f2717);
  const line = HAIRLINE[f.head];
  const sdf = (p: Vector3) => skinSdf(p.x, p.y, p.z, f);
  const normal = (p: Vector3) => {
    const e = 0.0025;
    return new Vector3(
      sdf(new Vector3(p.x + e, p.y, p.z)) - sdf(new Vector3(p.x - e, p.y, p.z)),
      sdf(new Vector3(p.x, p.y + e, p.z)) - sdf(new Vector3(p.x, p.y - e, p.z)),
      sdf(new Vector3(p.x, p.y, p.z + e)) - sdf(new Vector3(p.x, p.y, p.z - e)),
    ).normalize();
  };
  const surface = (d: Vector3) => {
    let r = 0.16;
    while (r > 0.02 && sdf(C.clone().addScaledVector(d, r)) > 0) r -= 0.001;
    let lo = r, hi = r + 0.001;
    for (let i = 0; i < 14; i++) {
      const m = (lo + hi) / 2;
      if (sdf(C.clone().addScaledVector(d, m)) > 0) hi = m;
      else lo = m;
    }
    return C.clone().addScaledVector(d, lo);
  };
  const angle = (p: Vector3) => Math.abs(Math.atan2(p.x, p.z - 0.0082));
  /** Hauteur au-dessus de la lisière ; la femme a une mèche balayée. */
  const above = (p: Vector3) => {
    const signed = Math.atan2(p.x, p.z - 0.0082), a = Math.abs(signed);
    let l = line(a);
    if (woman && a < 1.15) l -= 0.03 * sm(0.55, -0.85, signed) * sm(1.15, 0.7, a);
    return p.y - l;
  };
  /** Sous une coiffe, les cheveux sont plaqués. */
  const room = (p: Vector3) => (gear && gear(p.x, p.y, p.z) < 0 ? 0.0028 : 1);
  const vert = (p: Vector3, n: Vector3, paint: V) => {
    const w = toWorld(F, [p.x, p.y, p.z]);
    return { p: w, n: toWorld(F, [p.x + n.x * 0.01, p.y + n.y * 0.01, p.z + n.z * 0.01]).sub(w).normalize(), region: REGION.hair, skin, paint };
  };
  const top = (p: Vector3) => sm(0.07, 0.11, p.y);
  const front = (p: Vector3) => Math.exp(-(((p.x - 0.008) / 0.045) ** 2)) * sm(0.04, 0.075, p.z) * sm(0.075, 0.095, p.y);
  /** Épaisseur de la masse, à zéro sur la lisière. */
  const mass = (p: Vector3) => sm(-0.001, 0.016, above(p)) * (woman ? 0.0075 + 0.009 * top(p) : 0.0028 + 0.0092 * top(p) + 0.009 * front(p));

  /* Fond : une calotte fine qui se fond dans la peau à la lisière. */
  const NP = 80, NE = 26;
  const P: Vector3[][] = [];
  for (let i = 0; i <= NP; i++) {
    const phi = (i / NP) * 2 * Math.PI - Math.PI;
    let lo = -0.9, hi = 1.4;
    for (let k = 0; k < 20; k++) {
      const m = (lo + hi) / 2;
      const d = new Vector3(Math.sin(phi) * Math.cos(m), Math.sin(m), Math.cos(phi) * Math.cos(m));
      if (above(surface(d)) < -0.003) lo = m;
      else hi = m;
    }
    const e0 = (lo + hi) / 2;
    P.push(Array.from({ length: NE + 1 }, (_, j) => {
      const v = (j / NE) ** 1.25;
      const e = e0 + (Math.PI / 2 - e0) * v;
      return surface(new Vector3(Math.sin(phi) * Math.cos(e), Math.sin(e), Math.cos(phi) * Math.cos(e)));
    }));
  }
  const verts = [], idx: number[] = [];
  for (let i = 0; i <= NP; i++)
    for (let j = 0; j <= NE; j++) {
      const s = P[i]![j]!, n = normal(s), a = above(s);
      const h = Math.min(mass(s) * 0.75, room(s)) + 0.0006;
      const p = s.clone().addScaledVector(n, h);
      // La peau sous les premiers cheveux : lisière douce, grainée.
      const sp = skinPaint(s.x, s.y, s.z, f);
      const flesh: V = [baseSkin[0]! * (1 + sp[0]), baseSkin[1]! * (1 + sp[1]), baseSkin[2]! * (1 + sp[2])];
      const t = sm(-0.006, 0.013, a + jit(0.002));
      verts.push(vert(p, n, paintFor(mix(flesh, mul(colour, 0.78 + 0.12 * rand()), t))));
    }
  for (let i = 0; i < NP; i++)
    for (let j = 0; j < NE; j++) {
      const a = i * (NE + 1) + j, c = a + NE + 1;
      idx.push(a, c, c + 1, a, c + 1, a + 1);
    }
  b.addMesh(verts, idx);

  /** Une mèche : un ruban qui suit `path`, arrondi par ses normales, effilé. `skinTo` fond sa racine dans la peau. */
  const ribbon = (path: { p: Vector3; n: Vector3 }[], width: number, tone: number, fade = 1, flesh: V = colour) => {
    const vs: ReturnType<typeof vert>[] = [], is: number[] = [];
    const N = path.length - 1;
    path.forEach(({ p, n }, k) => {
      const t = k / N;
      const tan = path[Math.min(N, k + 1)]!.p.clone().sub(path[Math.max(0, k - 1)]!.p).normalize();
      const side = n.clone().cross(tan).normalize();
      const w = width * (k === N ? 0.1 : Math.sin(Math.PI * (0.22 + 0.7 * t)) ** 0.6);
      const shine = 1 + 0.42 * Math.exp(-(((p.y - 0.098 + 0.25 * p.x * p.x) / 0.016) ** 2));
      const c = paintFor(mix(flesh, mul(colour, tone * shine * (0.86 + 0.22 * t)), fade));
      for (const s of [-1, 1]) vs.push(vert(p.clone().addScaledVector(side, (s * w) / 2), n.clone().addScaledVector(side, s * 0.16).normalize(), c));
    });
    for (let k = 0; k < N; k++) {
      const a = k * 2;
      is.push(a, a + 3, a + 1, a, a + 2, a + 3);
    }
    b.addMesh(vs, is);
  };

  /** Le sens du peigne en un point. */
  const flow = (p: Vector3): Vector3 => {
    const back = sm(-0.02, -0.07, p.z), up = top(p);
    const side = new Vector3(0, -0.45 - 0.55 * back, -1 + 0.85 * back);
    const parting = 0.032;
    const over = woman ? new Vector3(-0.35, -0.2, -1) : p.x > parting ? new Vector3(0.75, -0.15, -0.6) : new Vector3(-0.62, 0.05, -0.8);
    const d = side.lerp(over, up);
    if (woman) {
      const k = new Vector3(0, -0.02, -0.085).sub(p).normalize();
      d.normalize().lerp(k, 0.75 - 0.35 * sm(0.04, 0.09, p.z));
    }
    return d.normalize();
  };

  /* Les mèches : des racines réparties sur le crâne. */
  const COUNT = 3900;
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < COUNT; i++) {
    const y = 1 - (2 * (i + 0.5)) / COUNT, r = Math.sqrt(1 - y * y), a = i * golden;
    const d = new Vector3(Math.cos(a) * r + jit(0.02), y + jit(0.02), Math.sin(a) * r + jit(0.02)).normalize();
    if (d.y < -0.65) continue;
    let s = surface(d);
    const ab = above(s);
    if (ab < 0.0005) continue;
    const edge = sm(0, 0.018, ab);
    const sp = skinPaint(s.x, s.y, s.z, f);
    const flesh: V = [baseSkin[0]! * (1 + sp[0]), baseSkin[1]! * (1 + sp[1]), baseSkin[2]! * (1 + sp[2])];
    const t = top(s), fr = front(s);
    const length = (woman ? 0.052 + 0.022 * t : 0.015 + 0.032 * t + 0.016 * fr) * (0.55 + 0.45 * edge) * (0.8 + 0.4 * rand());
    const lift = (woman ? 0.0025 + 0.003 * t : 0.0012 + 0.0045 * t + 0.006 * fr) * edge * (0.7 + 0.6 * rand());
    const N = q(4, 3), path: { p: Vector3; n: Vector3 }[] = [];
    const twist = jit(0.2);
    const s0 = s.clone();
    for (let k = 0; k <= N; k++) {
      const u = k / N;
      const n = normal(s);
      const h = Math.min(mass(s) * 0.75 + lift * Math.sin(Math.PI * Math.min(1, u * 0.8 + 0.08)) + 0.0004, room(s)) + 0.0009;
      path.push({ p: s.clone().addScaledVector(n, h), n });
      const dir = flow(s).applyAxisAngle(n, twist * (1 - u));
      dir.addScaledVector(n, -dir.dot(n)).normalize();
      s = s.clone().addScaledVector(dir, length / N);
      for (let it = 0; it < 3; it++) s.addScaledVector(normal(s), -Math.max(-0.003, Math.min(0.003, sdf(s))));
    }
    ribbon(path, (woman ? 0.0056 : 0.0048) * (0.75 + 0.5 * rand()) * (0.35 + 0.65 * edge), (0.9 + 0.2 * rand()) * (1 + 0.17 * Math.sin((2 * Math.PI * (s0.x + 0.55 * s0.z)) / 0.019 + 2 * Math.sin(s0.z * 55)) * top(s0)), 0.66 + 0.34 * sm(0, 0.01, ab), flesh);
  }

  /* La queue de cheval : des mèches autour de sa ligne, et son élastique. */
  if (tie.length) {
    const pts = tie.map((l) => new Vector3(...l));
    const at = (t: number) => {
      const x = Math.min(pts.length - 1.001, t * (pts.length - 1)), i = Math.floor(x);
      return pts[i]!.clone().lerp(pts[i + 1]!, x - i);
    };
    const radius = curve1([[0, 0.01], [0.08, 0.022], [0.35, 0.042], [0.65, 0.039], [0.88, 0.024], [1, 0.006]]);
    const CLUMPS = 13;
    const clumps = Array.from({ length: CLUMPS }, (_, c) => ({ a: (c / CLUMPS) * 2 * Math.PI + jit(0.25), depth: c < 5 ? 0.25 + 0.35 * rand() : 0.74 + 0.3 * rand(), end: 0.9 + 0.1 * rand(), wave: jit(0.7), phase: rand() * 6, tone: 0.86 + 0.28 * rand() }));
    for (let i = 0; i < 520; i++) {
      const c = clumps[i % CLUMPS]!;
      const da = jit(0.34), dd = jit(0.17), t1 = c.end * (0.9 + 0.1 * rand());
      const path = Array.from({ length: q(10, 7) }, (_, k) => {
        const t = (k / q(9, 6)) * t1;
        const p = at(t), tan = at(Math.min(1, t + 0.05)).sub(at(Math.max(0, t - 0.05))).normalize();
        const u = new Vector3(1, 0, 0), v = tan.clone().cross(u).normalize();
        // Vers la pointe, les cheveux d'une mèche se resserrent.
        const gather = 1 - 0.6 * sm(0.45, 1, t / c.end);
        const th = c.a + c.wave * t + da * gather;
        const n = u.clone().multiplyScalar(Math.cos(th)).addScaledVector(v, Math.sin(th));
        p.addScaledVector(n, radius(t) * (c.depth + dd * gather) + 0.0025 * Math.sin(9 * t + c.phase) * t);
        return { p, n };
      });
      ribbon(path, 0.0058 * (0.6 + 0.6 * rand()), c.tone * (0.88 + 0.24 * rand()) * (c.depth < 0.65 ? 0.9 : 1));
    }
    const base = pts[1]!, tan = at(0.15).sub(at(0)).normalize();
    const u = new Vector3(1, 0, 0), v = tan.clone().cross(u).normalize();
    const ring = Array.from({ length: 25 }, (_, k) => {
      const th = (k / 24) * 2 * Math.PI;
      const n = u.clone().multiplyScalar(Math.cos(th)).addScaledVector(v, Math.sin(th));
      return { p: base.clone().addScaledVector(n, 0.014), n };
    });
    const vs = [], is: number[] = [];
    for (const { p, n } of ring) for (const s of [-1, 1]) vs.push({ ...vert(p.clone().addScaledVector(tan, s * 0.0045), n, [-0.8, -0.8, -0.8]), region: REGION.hair });
    for (let k = 0; k < 24; k++) is.push(k * 2, k * 2 + 3, k * 2 + 1, k * 2, k * 2 + 2, k * 2 + 3);
    b.addMesh(vs, is);
  }
}
