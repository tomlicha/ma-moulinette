/** Essai (jetable) : tête debout + trois coiffes. */
import { optimise, compact } from './optimise.ts';
import { Mesh, MeshBasicMaterial, DoubleSide, BufferGeometry as Geo, Float32BufferAttribute, Raycaster, Vector2, ShapeUtils, CatmullRomCurve3, TubeGeometry, Vector3, SphereGeometry, CylinderGeometry, type BufferGeometry } from 'three';
import { REGION } from '../../../src/render/core/asset-contract.ts';
import { solveBindPose } from '../../../src/render/riders/run-pose.ts';
import { bakeAo } from '../../assets/ao.ts';
import { neckTube } from '../../assets/avatar.ts';
import { FIGURE } from '../../assets/figure.ts';
import { GlbWriter } from '../../assets/gltf.ts';
import { MeshBuilder } from '../../assets/mesh.ts';
import { Tube } from '../../assets/sdf.ts';
import { buildHead, headFrame, skinSdf, toWorld, cap as oldCap } from './head-proto.ts';
import { grid, geo, sm, curve1, type V, q, sides } from './kit.ts';
import { hairstyle } from './hair.ts';

const F_ = FIGURE.m;
const face = F_.face;
const pose = solveBindPose();
const F = headFrame(pose);
const skin = { joints: [0], weights: [1] };
const W = (l: V) => toWorld(F, l);

const C: V = [0, 0.028, -0.008]; // centre des rayons, dans le crâne
/** Distance du centre à la peau dans la direction d. */
function reach(c: V, d: V): number {
  let r = 0.16;
  while (r > 0.02 && skinSdf(c[0] + d[0] * r, c[1] + d[1] * r, c[2] + d[2] * r, face) > 0) r -= 0.001;
  let lo = r, hi = r + 0.001;
  for (let i = 0; i < 8; i++) {
    const m = (lo + hi) / 2;
    if (skinSdf(c[0] + d[0] * m, c[1] + d[1] * m, c[2] + d[2] * m, face) > 0) hi = m;
    else lo = m;
  }
  return lo;
}
const dir = (phi: number, e: number): V => [Math.sin(phi) * Math.cos(e), Math.sin(e), Math.cos(phi) * Math.cos(e)];
const add = (a: V, d: V, r: number): V => [a[0] + d[0] * r, a[1] + d[1] * r, a[2] + d[2] * r];

/** Élévation (vue du centre) du point de la coiffe à l'azimut phi qui est à la hauteur y. */
function elevationAt(phi: number, y: number, gap: number): number {
  let lo = -0.9, hi = 1.4;
  for (let i = 0; i < 22; i++) {
    const m = (lo + hi) / 2;
    const d = dir(phi, m);
    if (C[1] + d[1] * (reach(C, d) + gap) < y) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

/* ---------- Coque épousant le crâne (casquette, visière) ---------- */
/** Hauteur du bord selon l'azimut (0 devant, π derrière). */
const rimY = curve1([[0, 0.047], [0.55, 0.045], [1.1, 0.034], [1.57, 0.026], [2.2, 0.006], [2.7, -0.006], [Math.PI, -0.008]]);

const NP = 144, NE = 40;
const phis = Array.from({ length: NP }, (_, i) => (i / NP) * 2 * Math.PI - Math.PI);

/** Rayons lissés de la calotte : rows[j][i], j de 0 (bord) à NE (sommet). */
function crownRadii() {
  const rows: number[][] = [], els: number[][] = [];
  for (let j = 0; j <= NE; j++) {
    const v = j / NE;
    rows.push([]); els.push([]);
    for (const phi of phis) {
      const a = Math.abs(phi);
      // L'ouverture arrière : le bord remonte en arche.
      const arch = a > 2.72 ? 0.034 * Math.sqrt(Math.max(0, 1 - ((Math.PI - a) / 0.42) ** 2)) : 0;
      const e0 = elevationAt(phi, rimY(a) + arch, 0.006);
      const e = e0 + (Math.PI / 2 - e0) * v;
      const front = Math.exp(-((phi / 0.75) ** 2));
      // Le panneau avant, structuré : il se tient au-dessus du front au lieu de coller au crâne.
      const puff = 0.011 * front * Math.sin(Math.PI * Math.min(1, v * 1.25)) ** 0.8;
      const gap = 0.0048 + 0.0028 * sm(0, 0.5, v) + puff;
      els[j]!.push(e);
      rows[j]!.push(reach(C, dir(phi, e)) + gap);
    }
  }
  // Lissage : la toile tendue ne suit pas les bosses du crâne, mais ne rentre jamais dedans.
  const floor = rows.map((r) => r.map((x) => x - 0.0025));
  for (let it = 0; it < 30; it++) {
    const prev = rows.map((r) => [...r]);
    for (let j = 1; j <= NE; j++)
      for (let i = 0; i < NP; i++) {
        const up = prev[Math.min(NE, j + 1)]![i]!, dn = prev[j - 1]![i]!;
        const lf = prev[j]![(i + NP - 1) % NP]!, rt = prev[j]![(i + 1) % NP]!;
        rows[j]![i] = Math.max(floor[j]![i]!, (up + dn + lf + rt) / 4);
      }
  }
  const top = rows[NE]!.reduce((s, x) => s + x, 0) / NP;
  rows[NE]!.fill(top);
  return { rows, els };
}

const crown = crownRadii();
const crownPoint = (i: number, j: number, lift = 0): V => {
  const k = ((i % NP) + NP) % NP;
  return add(C, dir(phis[k]!, crown.els[j]![k]!), crown.rows[j]![k]! + lift);
};
const nearestI = (phi: number) => Math.round(((phi + Math.PI) / (2 * Math.PI)) * NP);

function tube(b: MeshBuilder, pts: V[], radius: number, region: number, closed = false, flat = 1, paint = 0) {
  const c = new CatmullRomCurve3(pts.map((p) => new Vector3(...p)), closed);
  const g: BufferGeometry = new TubeGeometry(c, q(Math.max(24, pts.length * 2), Math.max(12, Math.round(pts.length * 0.8))), radius, sides(radius), closed);
  geo(b, g, region, (p) => W([p.x, p.y, p.z]), flat, paint);
}

/* ---------- Visière ---------- */
function brim(b: MeshBuilder, o: { half: number; length: number; droop: number; bend: number; region: number; edge: number; baseLift: number }) {
  const NS = q(64, 40), NT = q(18, 10);
  const inner = (s: number): V => {
    const phi = s * o.half;
    const x = ((phi + Math.PI) / (2 * Math.PI)) * NP;
    const i = Math.floor(x), f = x - i;
    const a = crownPoint(i, 0, o.baseLift), c = crownPoint(i + 1, 0, o.baseLift);
    return [a[0] + (c[0] - a[0]) * f, a[1] + (c[1] - a[1]) * f + 0.004, a[2] + (c[2] - a[2]) * f];
  };
  const point = (s: number, t: number, off: number): V => {
    const p = inner(s);
    const len = o.length * Math.max(0, 1 - Math.abs(s) ** 2.6) ** 0.55;
    const phi = s * o.half;
    let dx = Math.sin(phi) * 0.22, dz = 1 - 0.22 * (1 - Math.cos(phi));
    const n = Math.hypot(dx, dz); dx /= n; dz /= n;
    const k = len / o.length;
    const y = p[1] - (o.droop * t * t + o.bend * s * s * t) * k;
    return [p[0] + dx * len * t, y + off, p[2] + dz * len * t];
  };
  const ss = Array.from({ length: NS + 1 }, (_, i) => -1 + (2 * i) / NS);
  const ts = Array.from({ length: NT + 1 }, (_, j) => j / NT);
  grid(b, ss, ts, (s, t) => W(point(s, t, 0.0022)), () => o.region, { flip: true, outward: [0, 1, 0] });
  grid(b, ss, ts, (s, t) => W(point(s, t, -0.0022)), () => REGION.helmetLiner, { outward: [0, -1, 0] });
  tube(b, ss.map((s) => point(s, 1, 0)), 0.0024, o.edge);
  // Surpiqûres.
  for (const t of [0.42, 0.62, 0.82]) tube(b, ss.slice(3, -3).map((s) => point(s, t, 0.0023)), 0.00038, o.region, false, 1, -0.4);
}

/* ---------- 1. Casquette de course retravaillée ---------- */
export function runningCap(b: MeshBuilder) {
  const is = Array.from({ length: NP + 1 }, (_, i) => i);
  // La forme se calcule finement, la toile n'en dessine qu'un rang sur deux.
  const js = Array.from({ length: q(NE, NE / 2) + 1 }, (_, j) => j * q(1, 2));
  grid(b, is, js, (i, j) => W(crownPoint(i, j)), (i) => {
    const a = Math.abs((((i % NP) + NP) % NP) / NP * 2 * Math.PI - Math.PI);
    return a > 1.6 ? REGION.helmet : REGION.helmet;
  }, { outward: 'radial', center: W(C), paint: (i, j) => {
    // Les flancs en maille ajourée : un ton plus sombre, piqueté.
    const phi = (((i % NP) + NP) % NP) / NP * 2 * Math.PI - Math.PI, a = Math.abs(phi), v = j / NE;
    const mesh = sm(1.08, 1.14, a) * sm(2.25, 2.19, a) * sm(0.1, 0.14, v) * sm(0.7, 0.64, v);
    const hole = (i + (j % 2)) % 2 ? -0.16 : -0.02;
    return mesh * hole;
  } });
  logoSurfaceEnd = b.indices.length;
  // Coutures des six panneaux.
  for (const phi of [0, 1.05, 2.09, -1.05, -2.09]) {
    const i = nearestI(phi);
    tube(b, Array.from({ length: NE + 1 }, (_, j) => crownPoint(i, j, 0.0002)), 0.00065, REGION.helmet, false, 1, -0.45);
  }
  // Ganse du bord, qui suit aussi l'arche arrière.
  tube(b, Array.from({ length: NP / 2 }, (_, k) => crownPoint(k * 2, 0, 0.0006)), 0.0023, REGION.helmetAlt, true);
  // Bandeau anti-sueur visible sous l'arche et patte de serrage.
  const strap = Array.from({ length: 17 }, (_, k) => {
    const phi = Math.PI - 0.45 + (0.9 * k) / 16;
    const d = dir(phi, elevationAt(phi, -0.002, 0.006));
    return add(C, d, reach(C, d) + 0.0062);
  });
  tube(b, strap, 0.0045, REGION.helmetLiner, false, 0.45);
  tube(b, strap.slice(6, 11).map(([x, y, z]) => [x, y, z - 0.0022] as V), 0.0048, REGION.helmetAlt, false, 0.6);
  // Bouton et œillets.
  const top = crownPoint(0, NE);
  const button = new SphereGeometry(0.0072, 16, 10).scale(1, 0.55, 1);
  geo(b, button, REGION.helmetAlt, (p) => W([p.x, top[1] + p.y + 0.001, top[2] + p.z]));
  for (const phi of [0.52, -0.52, 1.57, -1.57, 2.62, -2.62]) {
    const i = nearestI(phi), j = Math.round(NE * 0.76);
    const p = crownPoint(i, j, 0.0004);
    const n = new Vector3(p[0] - C[0], p[1] - C[1], p[2] - C[2]).normalize();
    const ring: V[] = Array.from({ length: 12 }, (_, k) => {
      const a = (k / 12) * 2 * Math.PI;
      const u = new Vector3(0, 1, 0).cross(n).normalize(), v = n.clone().cross(u);
      const q = new Vector3(...p).addScaledVector(u, Math.cos(a) * 0.0029).addScaledVector(v, Math.sin(a) * 0.0029);
      return [q.x, q.y, q.z];
    });
    tube(b, ring, 0.0008, REGION.helmetLiner, true);
  }
  brim(b, { half: 0.9, length: 0.07, droop: 0.014, bend: 0.035, region: REGION.helmet, edge: REGION.helmet, baseLift: 0.0005 });
}

/** Fin des triangles qui portent le logo, quand le reste de la coiffe passe devant. */
let logoSurfaceEnd: number | undefined;
/* ---------- 2. Visière ---------- */
export function visor(b: MeshBuilder) {
  const NV = 8, H = 0.027;
  const is = Array.from({ length: NP + 1 }, (_, i) => i);
  const vs = Array.from({ length: NV + 1 }, (_, j) => j / NV);
  const band = (i: number, v: number, lift: number): V => {
    const k = ((i % NP) + NP) % NP, phi = phis[k]!, a = Math.abs(phi);
    const h = H - 0.012 * sm(0.9, 2.6, a);
    const y = (a > 2.72 ? rimY(a) + 0.008 : rimY(a)) + h * v;
    const e = elevationAt(phi, y, 0.007);
    const d = dir(phi, e);
    return add(C, d, reach(C, d) + 0.0062 + lift + 0.0022 * Math.sin(Math.PI * v));
  };
  grid(b, is, vs, (i, v) => W(band(i, v, 0)), (_i, v) => (v > 0.35 && v < 0.65 ? REGION.helmetAlt : REGION.helmet), { outward: 'radial', center: W(C) });
  logoSurfaceEnd = b.indices.length;
  for (const v of [0, 1]) tube(b, Array.from({ length: NP / 2 }, (_, k) => band(k * 2, v, 0)), 0.002, REGION.helmet, true);
  // Serrage derrière.
  tube(b, Array.from({ length: 9 }, (_, k) => band(nearestI(Math.PI) - 8 + k * 2, 0.5, 0.0025)), 0.0062, REGION.helmetLiner, false, 0.5);
  brim(b, { half: 0.98, length: 0.078, droop: 0.018, bend: 0.028, region: REGION.helmet, edge: REGION.helmetAlt, baseLift: 0.001 });
}

/* ---------- 3. Bob ---------- */
const bobRim = curve1([[0, 0.05], [0.8, 0.041], [1.57, 0.027], [2.4, 0.014], [Math.PI, 0.008]]);
const bobY = curve1([[0, 0], [0.35, 0.47], [0.6, 0.79], [0.72, 0.9], [0.85, 0.972], [1, 1]]);
const bobR = curve1([[0, 1], [0.35, 0.93], [0.6, 0.86], [0.72, 0.78], [0.85, 0.56], [1, 0]]);
export function bob(b: MeshBuilder) {
  const CZ = -0.008, TOP = 0.13;
  const radial = (phi: number, y: number) => reach([0, y, CZ], [Math.sin(phi), 0, Math.cos(phi)]);
  // Le plan du bob au niveau du bord : une ellipse qui contient la tête partout.
  let a = 0, f = 0, back = 0;
  for (let k = 0; k < 120; k++) {
    const phi = (k / 120) * 2 * Math.PI - Math.PI;
    for (const y of [bobRim(Math.abs(phi)), 0.06, 0.075]) {
      const r = radial(phi, y) + 0.0075;
      if (Math.abs(Math.abs(phi) - Math.PI / 2) < 0.06) a = Math.max(a, r);
      if (Math.abs(phi) < 0.06) f = Math.max(f, r);
      if (Math.abs(phi) > 3.08) back = Math.max(back, r);
    }
  }
  const ellipse = (phi: number) => {
    const s = Math.sin(phi), c = Math.cos(phi), d = c >= 0 ? f : back;
    return 1 / Math.hypot(s / a, c / d);
  };
  const NP2 = q(128, 80), NV = q(30, 18);
  const phis2 = Array.from({ length: NP2 + 1 }, (_, i) => (i / NP2) * 2 * Math.PI - Math.PI);
  const vs = Array.from({ length: NV + 1 }, (_, j) => j / NV);
  const side = (phi: number, v: number, lift = 0): V => {
    const y0 = bobRim(Math.abs(phi));
    // v : 0 au bord, 0,66 à l'arête du dessus, 1 au centre du plateau.
    let r: number, y: number;
    // Toile souple : de légers plis, et un seul galbe du bord au sommet.
    y = y0 + (TOP - y0) * bobY(v);
    const fold = 0.0011 * Math.sin(3 * phi + 11 * v) * Math.sin(Math.PI * Math.min(1, v / 0.66));
    const wide = Math.max(ellipse(phi), radial(phi, Math.min(y, 0.085)) + 0.008);
    r = Math.max(wide * bobR(v), y < TOP - 0.012 ? radial(phi, y) + 0.008 : 0) + fold * (1 - v);
    return [Math.sin(phi) * (r + lift), y, CZ + Math.cos(phi) * (r + lift)];
  };
  grid(b, phis2, vs, (p, v) => W(side(p, v)), () => REGION.helmet, { outward: 'radial', center: W([0, 0.06, CZ]),
    paint: (p, v) => (Math.abs(Math.sin(p * 2)) < 0.03 && v < 0.64 ? -0.1 : 0) });
  logoSurfaceEnd = b.indices.length;
  // Galon et couture du dessus.
  const hb = Array.from({ length: 5 }, (_, j) => (j / 4) * 0.13 + 0.02);
  grid(b, phis2, hb, (p, v) => W(side(p, v, 0.0014)), () => REGION.helmetAlt, { outward: 'radial', center: W([0, 0.06, CZ]) });
  tube(b, phis2.slice(0, -1).map((p) => side(p, 0.7, 0.0003)), 0.0007, REGION.helmet, true, 1, -0.2);
  // Bord tombant.
  const NT = q(14, 8);
  const ts = Array.from({ length: NT + 1 }, (_, j) => j / NT);
  const lip = (phi: number, t: number, off: number): V => {
    const base = side(phi, 0);
    const front = Math.exp(-((phi / 1.1) ** 2));
    const w = 0.043 + 0.006 * front;
    const ang = 1.02 - 0.36 * front;
    const wav = 0.0032 * Math.sin(phi * 4 + 0.6) * t;
    const out = w * t * Math.cos(ang), down = w * Math.sin(ang) * t * (0.85 + 0.15 * t);
    return [base[0] + Math.sin(phi) * out, base[1] - down + wav + off, base[2] + Math.cos(phi) * out];
  };
  grid(b, phis2, ts, (p, t) => W(lip(p, t, 0.0018)), () => REGION.helmet, { outward: 'radial-up', center: W(C) });
  grid(b, phis2, ts, (p, t) => W(lip(p, t, -0.0018)), () => REGION.helmet, { outward: 'radial-down', center: W(C), paint: () => -0.28 });
  tube(b, phis2.slice(0, -1).map((p) => lip(p, 1, 0)), 0.0025, REGION.helmet, true);
  for (const t of [0.22, 0.4, 0.58, 0.76]) tube(b, phis2.slice(0, -1).map((p) => lip(p, t, 0.0021)), 0.0004, REGION.helmet, true, 1, -0.4);
  for (const phi of [1.4, 1.75, -1.4, -1.75]) {
    const p = side(phi, 0.45, 0.001);
    const n = new Vector3(Math.sin(phi), 0.1, Math.cos(phi)).normalize();
    const u = new Vector3(0, 1, 0).cross(n).normalize(), v = n.clone().cross(u);
    tube(b, Array.from({ length: 12 }, (_, k) => {
      const t = (k / 12) * 2 * Math.PI;
      const q = new Vector3(...p).addScaledVector(u, Math.cos(t) * 0.0034).addScaledVector(v, Math.sin(t) * 0.0034);
      return [q.x, q.y, q.z] as V;
    }), 0.0009, REGION.helmetLiner, true);
  }
}
void CylinderGeometry;

/* ---------- Notre logo : l'écusson de l'application (public/favicon.svg), en pièce cousue sur le devant ---------- */
type P2 = [number, number];
/** Le carré arrondi du logo, dans son repère de 100 × 100. */
const badge: P2[] = (() => {
  const r = 22, out: P2[] = [];
  for (const [cx, cy, a0] of [[78, 22, -90], [78, 78, 0], [22, 78, 90], [22, 22, 180]] as const)
    for (let k = 0; k <= 8; k++) {
      const a = ((a0 + (k * 90) / 8) * Math.PI) / 180;
      out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  return out;
})();
/* Les couleurs du logo passent, dans cet essai, par des zones libres sur une tête (voir la planche). */
const LAYERS: { region: number; shapes: P2[][] }[] = [
  { region: REGION.sole, shapes: [badge] },
  { region: REGION.fluoPink, shapes: [[[13, 76], [34, 27], [34, 52], [28, 76]], [[50, 54], [66, 27], [66, 52], [50, 74]]] },
  { region: REGION.fluoYellow, shapes: [[[34, 27], [50, 54], [50, 74], [34, 52]], [[66, 27], [87, 76], [72, 76], [66, 52]]] },
  { region: REGION.runFoam, shapes: [[[34, 27], [40.5, 38], [34, 36], [28.8, 39]], [[66, 27], [71.2, 39], [66, 36], [59.5, 38]]] },
];
function logo(b: MeshBuilder, from: number, o: { y: number; size: number }) {
  const g = new Geo();
  g.setAttribute('position', new Float32BufferAttribute(b.positions, 3));
  g.setIndex(b.indices.slice(from, logoSurfaceEnd));
  const surface = new Mesh(g, new MeshBasicMaterial({ side: DoubleSide }));
  const ray = new Raycaster();
  const toward = new Vector3(...W([0, 0, 0])).sub(new Vector3(...W([0, 0, 1]))).normalize();
  const hit = (x: number, y: number) => {
    ray.set(new Vector3(...W([x, y, 0.4])), toward);
    const p = ray.intersectObject(surface)[0]?.point;
    if (!p) throw new Error(`logo hors de la toile : x=${x.toFixed(4)} y=${y.toFixed(4)}`);
    return p;
  };
  /** Le point du logo (repère 100 × 100) posé sur la toile, décollé de `lift`. Vu de face, x du dessin va vers la gauche de la tête. */
  const place = (u: number, v: number, lift: number) => {
    const x = ((u - 50) / 100) * o.size, y = o.y - ((v - 50) / 100) * o.size, d = 0.0005;
    const p = hit(x, y);
    const n = hit(x + d, y).sub(hit(x - d, y)).cross(hit(x, y + d).sub(hit(x, y - d))).normalize();
    if (n.dot(toward) > 0) n.negate();
    return { p: p.clone().addScaledVector(n, lift), n };
  };
  LAYERS.forEach(({ region, shapes }, layer) => {
    for (const shape of shapes) {
      const contour = shape.map(([u, v]) => new Vector2(u, v));
      for (const tri of ShapeUtils.triangulateShape(contour, [])) {
        const [a, c, d] = tri.map((i) => contour[i]!) as [Vector2, Vector2, Vector2];
        // Découpé fin, pour suivre le galbe.
        const N = Math.max(1, Math.ceil(Math.max(a.distanceTo(c), c.distanceTo(d), d.distanceTo(a)) / q(4, 12)));
        const verts = [], is: number[] = [], at: number[][] = [];
        for (let i = 0; i <= N; i++) {
          at.push([]);
          for (let j = 0; j <= N - i; j++) {
            const q = a.clone().addScaledVector(c.clone().sub(a), i / N).addScaledVector(d.clone().sub(a), j / N);
            const { p, n } = place(q.x, q.y, 0.002 + layer * 0.00035);
            at[i]!.push(verts.length);
            verts.push({ p, n, region, skin, paint: [0, 0, 0] as V });
          }
        }
        const face3 = (i0: number, i1: number, i2: number) => {
          const [p0, p1, p2] = [verts[i0]!, verts[i1]!, verts[i2]!];
          const out = p1.p.clone().sub(p0.p).cross(p2.p.clone().sub(p0.p)).dot(p0.n) > 0;
          is.push(i0, out ? i1 : i2, out ? i2 : i1);
        };
        for (let i = 0; i < N; i++)
          for (let j = 0; j < N - i; j++) {
            face3(at[i]![j]!, at[i + 1]![j]!, at[i]![j + 1]!);
            if (j < N - i - 1) face3(at[i + 1]![j]!, at[i + 1]![j + 1]!, at[i]![j + 1]!);
          }
        b.addMesh(verts, is);
      }
    }
  });
  // Le tour de la pièce, cousu.
  const edge = badge.map(([u, v]) => place(u, v, 0.0018).p);
  const rim = new TubeGeometry(new CatmullRomCurve3(edge, true), q(160, 64), 0.0007, q(6, 4), true);
  geo(b, rim, REGION.runFoam, (p) => p.clone(), 1, -0.04);
}
const LOGO: Record<string, { y: number; size: number } | undefined> = {
  casquette: { y: 0.08, size: 0.036 },
  visiere: { y: 0.0622, size: 0.018 },
  bob: { y: 0.093, size: 0.033 },
};

/* ---------- Assemblage ---------- */
const smax = (x: number, y: number) => Math.max(x, y);
const gears: Record<string, ((x: number, y: number, z: number) => number) | undefined> = {
  ancienne: (x, y, z) => oldCap(x, y, z, face),
  casquette: (x, y, z) => smax(skinSdf(x, y, z, face) - 0.009, rimY(Math.abs(Math.atan2(x, z - C[2]))) - y),
  visiere: (x, y, z) => { const r = rimY(Math.abs(Math.atan2(x, z - C[2]))); return smax(skinSdf(x, y, z, face) - 0.009, smax(r - y, y - (r + 0.027))); },
  bob: (x, y, z) => smax(skinSdf(x, y, z, face) - 0.007, bobRim(Math.abs(Math.atan2(x, z - C[2]))) - 0.006 - y),
};
const models = { casquette: runningCap, visiere: visor, bob };

for (const arg of process.argv.slice(2)) {
  // `nom`, `nom+neuf` (nouveaux cheveux), `nom+f` (la femme), `sans` (tête nue).
  const [name, ...flags] = arg.split('+') as [string, ...string[]];
  const fig = flags.includes('f') ? FIGURE.f : FIGURE.m;
  const fc = fig.face;
  const b = new MeshBuilder();
  const neck = new Tube(neckTube(pose, false, fig.torso));
  let hairRange: [number, number] | undefined;
  const hair = flags.includes('neuf') ? (m: MeshBuilder, fr: typeof F, gear: ((x: number, y: number, z: number) => number) | undefined, tie: V[]) => {
    const from = m.triangleCount;
    hairstyle(m, fr, fc, gear, tie);
    hairRange = [from, m.triangleCount];
  } : undefined;
  let capFrom: number | undefined;
  if (name === 'ancienne') await buildHead(b, pose, neck, 0, { cap: true, face: fc, hair });
  else if (name === 'sans') await buildHead(b, pose, neck, 0, { bare: true, face: fc, hair });
  else await buildHead(b, pose, neck, 0, { gear: gears[name], face: fc, hair });
  if (name !== 'ancienne' && name !== 'sans') {
    const from = b.indices.length;
    capFrom = from / 3;
    logoSurfaceEnd = undefined;
    models[name as keyof typeof models](b);
    logo(b, from, LOGO[name]!);
  }
  bakeAo({ mesh: b }, [{ mesh: b }], { radius: 0.06, cell: 0.004, strength: 0.6 });
  if (process.env.OPT) {
    // La plage de la fin d'abord, pour que l'autre garde ses bornes.
    if (capFrom !== undefined) console.log(arg, 'coiffe', optimise(b, { from: capFrom, to: b.triangleCount, occluders: 'self' }));
    if (hairRange) console.log(arg, 'cheveux', optimise(b, { from: hairRange[0], to: hairRange[1], occluders: 'all' }));
    compact(b);
  }
  const w = new GlbWriter();
  const scene = w.doc.createScene('tete');
  scene.addChild(w.doc.createNode('tete').setMesh(w.mesh('tete', b)));
  const at = (v: Vector3) => [v.x, v.y, v.z] as [number, number, number];
  scene.addChild(w.doc.createNode('focus').setTranslation(at(F.origin)));
  scene.addChild(w.doc.createNode('face').setTranslation(at(F.origin.clone().add(F.face))));
  scene.addChild(w.doc.createNode('up').setTranslation(at(F.origin.clone().add(F.axis))));
  await w.write(new URL(`./${arg.replaceAll('+', '-')}${process.env.OPT ? '-opt' : ''}.glb`, import.meta.url).pathname);
  console.log(arg, b.triangleCount);
}
