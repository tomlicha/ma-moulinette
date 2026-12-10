/**
 * La chaussure de running, à facettes : semelle d'usure crantée, mousse haute au talon, tige d'un seul tenant, ouverture
 * et col rembourré, languette, lacets, bande de flanc. La même pour le coureur à pied et pour la paire du paillasson.
 * Chaque triangle a ses propres sommets : les facettes se voient.
 */
import { BoxGeometry, CatmullRomCurve3, CylinderGeometry, Euler, Matrix4, Quaternion, TubeGeometry, Vector3, type BufferGeometry } from 'three';
import { REGION } from '../../src/render/core/asset-contract.ts';
import { OUTSOLE, SHOE_LENGTH as L, SHOE_OPENING, SHOE_STRIPE, shoeBottom, shoeFoam, shoeTop, shoeWidth, stripeHigh, stripeLow } from '../../src/shared/running-shoe.ts';
import { MeshBuilder, type Skin } from './mesh.ts';

type P = [number, number, number];

const STATIONS = 24;

/** Demi-section à `t`, de la ligne médiane du dessous à celle du dessus : `[côté, hauteur]`. */
function half(t: number, i: number): [number, number][] {
  const w = shoeWidth(t);
  const y0 = shoeBottom(t);
  const y1 = shoeFoam(t);
  const y2 = shoeTop(t);
  const open = t > SHOE_OPENING[0] && t < SHOE_OPENING[1];
  const lug = i % 4 < 2 ? 0.0024 : 0; // les crampons, visibles sur la tranche
  const up = (k: number) => y1 + (y2 - y1) * k;
  const flare = t < 0.2 ? 1.1 : 1.07; // le talon un peu évasé
  return [
    [0, y0], [0.86 * w, y0], [1.02 * w, y0 + OUTSOLE - lug], [flare * 1.04 * w, y0 + OUTSOLE + (y1 - y0 - OUTSOLE) * 0.42], [w, y1],
    [0.95 * w, up(0.42)], [0.78 * w, up(0.8)], [(open ? 0.6 : 0.44) * w, up(open ? 0.97 : 0.98)], [0, open ? y2 - 0.05 : y2 + 0.003],
  ];
}

function bandRegion(band: number, t: number): number {
  if (band < 2) return REGION.sole;
  if (band < 4) return REGION.runFoam;
  if (band === 7 && t > SHOE_OPENING[0] && t < SHOE_OPENING[1]) return REGION.liner;
  if (band < 6 && (t < 0.13 || t > 0.9)) return REGION.jerseyAlt; // contrefort et pare-pierres
  return REGION.runUpper;
}

/** Les triangles de la chaussure : talon à `x = -L/2`, pointe vers +x, semelle à `y = 0`, symétrique en `z`. */
function triangles(): { p: [P, P, P]; region: number }[] {
  const out: { p: [P, P, P]; region: number }[] = [];
  const tri = (a: P, b: P, c: P, region: number) => out.push({ p: [a, b, c], region });
  /** Le quad `a b c d`, retourné pour le flanc droit. */
  const quad = (a: P, b: P, c: P, d: P, side: number, region: number) => {
    const [first, second] = side > 0 ? [[a, b, c], [a, c, d]] : [[a, c, b], [a, d, c]];
    tri(first![0]!, first![1]!, first![2]!, region);
    tri(second![0]!, second![1]!, second![2]!, region);
  };
  const x = (t: number) => t * L - L / 2;
  const ring = (t: number, i: number, side: number): P[] => half(t, i).map(([z, y]) => [x(t), y, side * z]);

  for (let i = 0; i < STATIONS; i++) {
    const t0 = i / STATIONS;
    const t1 = (i + 1) / STATIONS;
    for (const side of [1, -1]) {
      const a = ring(t0, i, side);
      const b = ring(t1, i + 1, side);
      for (let j = 0; j < a.length - 1; j++) quad(a[j]!, b[j]!, b[j + 1]!, a[j + 1]!, side, bandRegion(j, (t0 + t1) / 2));
    }
  }
  for (const [t, i, end] of [[0, 0, -1], [1, STATIONS, 1]] as const) {
    const loop = [...ring(t, i, 1), ...ring(t, i, -1).reverse()];
    const mid: P = [x(t) + end * 0.008, (shoeBottom(t) + shoeTop(t)) / 2, 0];
    loop.forEach((p, j) => {
      const q = loop[(j + 1) % loop.length]!;
      const y = (p[1] + q[1]) / 2;
      const region = y < shoeBottom(t) + OUTSOLE ? REGION.sole : y < shoeFoam(t) ? REGION.runFoam : REGION.jerseyAlt;
      if (p[0] === q[0] && p[1] === q[1] && p[2] === q[2]) return;
      if (end < 0) tri(mid, p, q, region);
      else tri(mid, q, p, region);
    });
  }
  // La bande, posée juste au-dessus du flanc.
  const onSide = (t: number, k: number, side: number): P => {
    const h = half(t, 0).slice(4, 8);
    const s = Math.min(2.999, Math.max(0, k * 3));
    const j = Math.floor(s);
    const f = s - j;
    return [x(t), h[j]![1] + (h[j + 1]![1] - h[j]![1]) * f, side * (h[j]![0] + (h[j + 1]![0] - h[j]![0]) * f + 0.0022)];
  };
  const STEPS = 12;
  for (let i = 0; i < STEPS; i++) {
    const t0 = SHOE_STRIPE[0] + ((SHOE_STRIPE[1] - SHOE_STRIPE[0]) * i) / STEPS;
    const t1 = SHOE_STRIPE[0] + ((SHOE_STRIPE[1] - SHOE_STRIPE[0]) * (i + 1)) / STEPS;
    for (const side of [1, -1]) {
      quad(onSide(t0, stripeLow(t0), side), onSide(t1, stripeLow(t1), side), onSide(t1, stripeHigh(t1), side), onSide(t0, stripeHigh(t0), side), side, REGION.jerseyAlt);
    }
  }

  const solid = (geometry: BufferGeometry, region: number, matrix?: Matrix4) => {
    const g = geometry.toNonIndexed();
    if (matrix) g.applyMatrix4(matrix);
    const a = g.getAttribute('position').array;
    for (let i = 0; i < a.length; i += 9) {
      tri([a[i]!, a[i + 1]!, a[i + 2]!], [a[i + 3]!, a[i + 4]!, a[i + 5]!], [a[i + 6]!, a[i + 7]!, a[i + 8]!], region);
    }
  };
  const at = (position: Vector3, rotation: Euler, scale = new Vector3(1, 1, 1)) => new Matrix4().compose(position, new Quaternion().setFromEuler(rotation), scale);

  // Le col rembourré, autour de l'ouverture.
  const SPAN = 6;
  const rim = Array.from({ length: SPAN + 1 }, (_, i) => {
    const t = SHOE_OPENING[0] + 0.012 + ((SHOE_OPENING[1] - SHOE_OPENING[0] - 0.02) * i) / SPAN;
    const [z, y] = half(t, 0)[7]!;
    return new Vector3(x(t), y, z);
  });
  rim.push(...rim.map((p) => p.clone().setZ(-p.z)).reverse());
  solid(new TubeGeometry(new CatmullRomCurve3(rim, true), 24, 0.0095, 5, true), REGION.jerseyAlt);
  // La languette.
  solid(new CylinderGeometry(0.028, 0.034, 0.05, 8), REGION.runUpper, at(new Vector3(x(0.4), shoeTop(0.41) - 0.008, 0), new Euler(0, 0, 0.5), new Vector3(0.3, 1, 1)));
  // Les lacets, en croix sur le cou-de-pied.
  for (let i = 0; i < 5; i++) {
    const t = 0.455 + i * 0.052;
    const slope = Math.atan2(shoeTop(t + 0.03) - shoeTop(t - 0.03), 0.06 * L);
    for (const s of [1, -1]) {
      solid(new BoxGeometry(0.0075, 0.006, shoeWidth(t)), REGION.runFoam, at(new Vector3(x(t), shoeTop(t) + 0.0045, 0), new Euler(0, s * 0.34, slope, 'ZYX')));
    }
  }
  return out;
}

/**
 * Ajoute une chaussure à `b`, chaque sommet placé par `matrix` (sans miroir : il retournerait les faces). `welded` :
 * les sommets au même endroit et de même couleur sont partagés, le fichier est bien plus léger et la matière qui le dessine
 * doit faire les facettes (`flatShading`).
 */
export function addRunningShoe(b: MeshBuilder, matrix: Matrix4, skin: Skin, welded = false): void {
  const vertices: { p: Vector3; n: Vector3; region: number; skin: Skin }[] = [];
  const known = new Map<string, number>();
  const indices: number[] = [];
  for (const { p, region } of triangles()) {
    const corners = p.map((v) => new Vector3(...v).applyMatrix4(matrix)) as [Vector3, Vector3, Vector3];
    const [a, c, d] = corners;
    const n = c.clone().sub(a).cross(d.clone().sub(a)).normalize();
    for (const v of corners) {
      const key = welded ? `${v.x.toFixed(4)} ${v.y.toFixed(4)} ${v.z.toFixed(4)} ${region}` : String(vertices.length);
      let at = known.get(key);
      if (at === undefined) {
        known.set(key, (at = vertices.length));
        vertices.push({ p: v, n, region, skin });
      }
      indices.push(at);
    }
  }
  b.addMesh(vertices, indices);
}

/** La paire du paillasson, un peu de travers, comme quand on l'a quittée ; origine au milieu du paillasson. */
export function shoePair(): MeshBuilder {
  const b = new MeshBuilder();
  const still = { joints: [0], weights: [1] };
  for (const [x, z, yaw] of [[-0.15, -0.075, 0.28], [0.1, 0.07, -0.12]] as const) {
    addRunningShoe(b, new Matrix4().makeRotationY(yaw).setPosition(x, 0, z), still, true);
  }
  return b;
}
