/**
 * La casquette de course : six panneaux tendus au-dessus du crâne, le devant structuré, les flancs en maille, une
 * visière courbée, le bandeau et sa patte sous l'arche arrière, le logo cousu devant. Repère de la tête (`head.ts`).
 */
import { SphereGeometry, Vector3 } from 'three';
import { REGION } from '../../src/render/core/asset-contract.ts';
import { addBadge } from './badge.ts';
import { FIGURE, type FaceShape } from './figure.ts';
import { skinSdf, toWorld, type Frame } from './head.ts';
import { MeshBuilder, smooth, type Skin } from './mesh.ts';
import type { V3 } from './sdf.ts';
import { curve1, geo, grid, tube, type TubeLook } from './surface.ts';

/** Centre d'où la toile est tendue, dans le crâne. */
const C: V3 = [0, 0.028, -0.008];

/** Hauteur du bord selon l'angle autour de la tête (0 devant, π derrière). */
export const rimY = curve1([[0, 0.047], [0.55, 0.045], [1.1, 0.034], [1.57, 0.026], [2.2, 0.006], [2.7, -0.006], [Math.PI, -0.008]]);

/**
 * Ce que la casquette recouvre : dessous, les cheveux sont plaqués ; les lunettes et la queue de cheval l'évitent.
 * Négatif à l'intérieur.
 */
export const capSdf = (x: number, y: number, z: number, f: FaceShape = FIGURE.m.face, below = 0) =>
  Math.max(skinSdf(x, y, z, f) - 0.009, rimY(Math.abs(Math.atan2(x, z - C[2]))) - below - y);

/** Les cheveux se plaquent aussi juste sous le bord : un ruban parti de là repassait en pointe par-dessus la ganse. */
export const HAIR_PRESS = 0.012;

/** Pas autour de la tête et du bord au sommet où la forme est calculée ; la toile n'en dessine qu'un rang sur deux. */
const NP = 144;
const NE = 40;
const phis = Array.from({ length: NP }, (_, i) => (i / NP) * 2 * Math.PI - Math.PI);
const nearestI = (phi: number) => Math.round(((phi + Math.PI) / (2 * Math.PI)) * NP);
const dir = (phi: number, e: number): V3 => [Math.sin(phi) * Math.cos(e), Math.sin(e), Math.cos(phi) * Math.cos(e)];
const along = (a: V3, d: V3, r: number): V3 => [a[0] + d[0] * r, a[1] + d[1] * r, a[2] + d[2] * r];

/** La calotte du visage `f` : un point par pas (`i` autour, `j` du bord au sommet), soulevé de `lift`. */
function crownOf(f: FaceShape) {
  /** Distance de `C` à la peau dans la direction `d`. */
  const reach = (d: V3): number => {
    const inside = (r: number) => skinSdf(...along(C, d, r), f) <= 0;
    let r = 0.16;
    while (r > 0.02 && !inside(r)) r -= 0.001;
    let lo = r;
    let hi = r + 0.001;
    for (let i = 0; i < 8; i++) {
      const m = (lo + hi) / 2;
      if (inside(m)) lo = m;
      else hi = m;
    }
    return lo;
  };
  /** Élévation, vue de `C`, du point de la toile à l'angle `phi` et à la hauteur `y`. */
  const elevationAt = (phi: number, y: number, gap: number) => {
    let lo = -0.9;
    let hi = 1.4;
    for (let i = 0; i < 22; i++) {
      const m = (lo + hi) / 2;
      const d = dir(phi, m);
      if (C[1] + d[1] * (reach(d) + gap) < y) lo = m;
      else hi = m;
    }
    return (lo + hi) / 2;
  };
  const radii: number[][] = [];
  const elevations: number[][] = [];
  for (let j = 0; j <= NE; j++) {
    const v = j / NE;
    radii.push([]);
    elevations.push([]);
    for (const phi of phis) {
      const a = Math.abs(phi);
      // L'ouverture arrière : le bord remonte en arche.
      const arch = a > 2.72 ? 0.034 * Math.sqrt(Math.max(0, 1 - ((Math.PI - a) / 0.42) ** 2)) : 0;
      const e0 = elevationAt(phi, rimY(a) + arch, 0.006);
      const e = e0 + (Math.PI / 2 - e0) * v;
      // Le panneau avant, structuré : il se tient au-dessus du front au lieu de coller au crâne.
      const puff = 0.011 * Math.exp(-((phi / 0.75) ** 2)) * Math.sin(Math.PI * Math.min(1, v * 1.25)) ** 0.8;
      elevations[j]!.push(e);
      radii[j]!.push(reach(dir(phi, e)) + 0.0048 + 0.0028 * smooth(0, 0.5, v) + puff);
    }
  }
  // Lissage : la toile tendue ne suit pas les bosses du crâne, mais ne rentre jamais dedans.
  const floor = radii.map((r) => r.map((x) => x - 0.0025));
  for (let it = 0; it < 30; it++) {
    const prev = radii.map((r) => [...r]);
    for (let j = 1; j <= NE; j++)
      for (let i = 0; i < NP; i++) {
        const around = prev[Math.min(NE, j + 1)]![i]! + prev[j - 1]![i]! + prev[j]![(i + NP - 1) % NP]! + prev[j]![(i + 1) % NP]!;
        radii[j]![i] = Math.max(floor[j]![i]!, around / 4);
      }
  }
  radii[NE]!.fill(radii[NE]!.reduce((s, x) => s + x, 0) / NP);
  const point = (i: number, j: number, lift = 0): V3 => {
    const k = ((i % NP) + NP) % NP;
    return along(C, dir(phis[k]!, elevations[j]![k]!), radii[j]![k]! + lift);
  };
  return { point, reach, elevationAt };
}

type Crown = ReturnType<typeof crownOf>;

/** La visière : un arc de demi-angle `half` qui avance de `length`, tombe (`droop`) et se cintre (`bend`). */
function brim(b: MeshBuilder, skin: Skin, map: (p: Vector3) => Vector3, crown: Crown) {
  // `bend` retenu : plus cintrée, ses coins descendaient sur les branches des lunettes, qui la traversaient.
  const o = { half: 0.9, length: 0.07, droop: 0.014, bend: 0.022, baseLift: 0.0005 };
  const NS = 40;
  const NT = 10;
  const inner = (s: number): V3 => {
    const x = ((s * o.half + Math.PI) / (2 * Math.PI)) * NP;
    const i = Math.floor(x);
    const a = crown.point(i, 0, o.baseLift);
    const c = crown.point(i + 1, 0, o.baseLift);
    return [a[0] + (c[0] - a[0]) * (x - i), a[1] + (c[1] - a[1]) * (x - i) + 0.004, a[2] + (c[2] - a[2]) * (x - i)];
  };
  const point = (s: number, t: number, off: number): V3 => {
    const p = inner(s);
    const len = o.length * Math.max(0, 1 - Math.abs(s) ** 2.6) ** 0.55;
    const phi = s * o.half;
    const dx = Math.sin(phi) * 0.22;
    const dz = 1 - 0.22 * (1 - Math.cos(phi));
    const n = Math.hypot(dx, dz);
    const y = p[1] - (o.droop * t * t + o.bend * s * s * t) * (len / o.length);
    return [p[0] + (dx / n) * len * t, y + off, p[2] + (dz / n) * len * t];
  };
  const ss = Array.from({ length: NS + 1 }, (_, i) => -1 + (2 * i) / NS);
  const ts = Array.from({ length: NT + 1 }, (_, j) => j / NT);
  const world = (p: V3) => map(new Vector3(...p));
  grid(b, skin, ss, ts, (s, t) => world(point(s, t, 0.0022)), () => REGION.helmet, { outward: [0, 1, 0] });
  grid(b, skin, ss, ts, (s, t) => world(point(s, t, -0.0022)), () => REGION.helmetLiner, { outward: [0, -1, 0] });
  tube(b, skin, ss.map((s) => point(s, 1, 0)), 0.0024, REGION.helmet, map);
  // Surpiqûres.
  for (const t of [0.42, 0.62, 0.82]) tube(b, skin, ss.slice(3, -3).map((s) => point(s, t, 0.0023)), 0.00038, REGION.helmet, map, { paint: -0.4 });
}

/** Ajoute à `b` la casquette du visage `f`. */
export function runningCap(b: MeshBuilder, F: Frame, f: FaceShape = FIGURE.m.face, headBone = 0): void {
  const skin: Skin = { joints: [headBone], weights: [1] };
  const crown = crownOf(f);
  const map = (p: Vector3) => toWorld(F, [p.x, p.y, p.z]);
  const world = (p: V3) => toWorld(F, p);
  const cord = (pts: V3[], radius: number, region: number, look?: TubeLook) => tube(b, skin, pts, radius, region, map, look);

  const from = b.triangleCount;
  const is = Array.from({ length: NP + 1 }, (_, i) => i);
  const js = Array.from({ length: NE / 2 + 1 }, (_, j) => j * 2);
  grid(b, skin, is, js, (i, j) => world(crown.point(i, j)), () => REGION.helmet, {
    outward: 'radial',
    center: world(C),
    // Les flancs en maille ajourée : un ton plus sombre, en fines côtes.
    paint: (i, j) => {
      const a = Math.abs(((((i % NP) + NP) % NP) / NP) * 2 * Math.PI - Math.PI);
      const v = j / NE;
      const mesh = smooth(1.08, 1.14, a) * smooth(2.25, 2.19, a) * smooth(0.1, 0.14, v) * smooth(0.7, 0.64, v);
      return mesh * (i % 2 ? -0.16 : -0.02);
    },
  });
  const cloth = { from, to: b.triangleCount };
  // Coutures des six panneaux.
  for (const phi of [0, 1.05, 2.09, -1.05, -2.09]) {
    const i = nearestI(phi);
    cord(Array.from({ length: NE + 1 }, (_, j) => crown.point(i, j, 0.0002)), 0.00065, REGION.helmet, { paint: -0.45 });
  }
  // Ganse du bord, qui suit aussi l'arche arrière.
  cord(Array.from({ length: NP / 2 }, (_, k) => crown.point(k * 2, 0, 0.0006)), 0.0023, REGION.helmetAlt, { closed: true });
  // Bandeau sous l'arche et patte de serrage.
  const strap = Array.from({ length: 17 }, (_, k) => {
    const phi = Math.PI - 0.45 + (0.9 * k) / 16;
    const d = dir(phi, crown.elevationAt(phi, -0.002, 0.006));
    return along(C, d, crown.reach(d) + 0.0062);
  });
  cord(strap, 0.0045, REGION.helmetLiner, { flat: 0.45 });
  cord(strap.slice(6, 11).map(([x, y, z]): V3 => [x, y, z - 0.0022]), 0.0048, REGION.helmetAlt, { flat: 0.6 });
  // Bouton et œillets.
  const top = crown.point(0, NE);
  geo(b, skin, new SphereGeometry(0.0072, 16, 10).scale(1, 0.55, 1), REGION.helmetAlt, (p) => world([p.x, top[1] + p.y + 0.001, top[2] + p.z]));
  for (const phi of [0.52, -0.52, 1.57, -1.57, 2.62, -2.62]) {
    const p = new Vector3(...crown.point(nearestI(phi), Math.round(NE * 0.76), 0.0004));
    const n = p.clone().sub(new Vector3(...C)).normalize();
    const u = new Vector3(0, 1, 0).cross(n).normalize();
    const v = n.clone().cross(u);
    const ring = Array.from({ length: 12 }, (_, k): V3 => {
      const a = (k / 12) * 2 * Math.PI;
      return p.clone().addScaledVector(u, Math.cos(a) * 0.0029).addScaledVector(v, Math.sin(a) * 0.0029).toArray() as V3;
    });
    cord(ring, 0.0008, REGION.helmetLiner, { closed: true });
  }
  brim(b, skin, map, crown);
  addBadge(b, F, cloth, { y: 0.08, size: 0.036 }, 'badge', skin);
}
