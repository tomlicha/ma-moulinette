/**
 * Le poste de pilotage de « La Classique » : potence plongeur en 7, cintre rond guidoliné, leviers Campagnolo de
 * l'époque (gomme en forme de corne, lame percée) et gaines en grandes boucles. Les formes sont relevées sur des
 * photos de profil de vélos et de leviers des années 80, sans marque ni logo.
 */
import { CatmullRomCurve3, Vector3 } from 'three';
import { REGION } from '../../src/render/core/asset-contract.ts';
import { HEAD_TOP, STEER_UP } from './bike-geometry.ts';
import { HOOD_X, lerp } from './bike.ts';
import { band, pipe } from './classic-parts.ts';
import { curve, MeshBuilder, oval, roundEnds } from './mesh.ts';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const X = V(1, 0, 0);
const Y = V(0, 1, 0);

/** Où vont les gaines : la tête de fourche, l'étrier arrière et le dessus du tube horizontal. */
export interface CableRuns {
  fork: Vector3;
  /** Le centre de l'étrier arrière. */
  rear: Vector3;
  /** Hauteur de l'axe de la gaine couchée sur le tube horizontal. */
  along: number;
  /** Avant du tube horizontal. */
  topFront: number;
}

/** Centre du cintre, dans le collier de la potence. */
export const CLAMP = V(0, 0.874, 0.483);

/* ---------- Cintre ---------- */

/** Écart des poignées à l'axe, et rayon du virage, vu de dessus, entre le haut du cintre et elles. */
const DROP_X = HOOD_X;
const CORNER = 0.04;
/** Le cintrage vu de côté, du bout du virage à celui de la poignée : [devant la potence, sous la potence]. */
const BEND = [
  [0.04, 0],
  [0.065, 0.004],
  [0.089, 0.014],
  [0.109, 0.029],
  [0.12, 0.048],
  [0.124, 0.073],
  [0.12, 0.099],
  [0.107, 0.124],
  [0.087, 0.144],
  [0.061, 0.158],
  [0.029, 0.167],
  [-0.018, 0.178],
] as const;
/** Rayons du cintre guidoliné et du métal nu au milieu. */
const TAPE_R = 0.0128;
const BAR_R = 0.0119;
/** La guidoline commence à cette distance de l'axe. */
const TAPE_FROM = 0.046;

/** Une moitié du cintre (côté x positif), de `from` m de l'axe jusqu'au bout de la poignée. */
function halfBar(from: number): Vector3[] {
  const start = DROP_X - CORNER;
  const corner = Array.from({ length: 9 }, (_, i) => {
    const a = ((i + 1) / 9) * (Math.PI / 2);
    return V(start + CORNER * Math.sin(a), CLAMP.y, CLAMP.z + CORNER * (1 - Math.cos(a)));
  });
  const side = new CatmullRomCurve3(BEND.map(([ahead, below]) => V(DROP_X, CLAMP.y - below, CLAMP.z + ahead)), false, 'centripetal').getSpacedPoints(30);
  return [V(from, CLAMP.y, CLAMP.z), V(start, CLAMP.y, CLAMP.z), ...corner, ...side.slice(1)];
}

/** La ligne du cintre, d'un bout de poignée à l'autre. */
export function barLine(): Vector3[] {
  const left = halfBar(0);
  return [...left.slice(1).reverse().map((p) => V(-p.x, p.y, p.z)), ...left];
}

/** Un fil, un tube ou un fourreau de section ronde, courbé par les points donnés. */
function bent(b: MeshBuilder, points: Vector3[], radius: number, region: number, { samples = 80, ds = 0.012, radial = 8, front = X } = {}) {
  const spline = new CatmullRomCurve3(points, false, 'centripetal');
  const path = curve((t) => spline.getPoint(t), samples);
  b.sweep({ path, ds, radial, front, section: (_s, th) => oval(th, radius, radius, radius, radius), region, capStart: 'flat', capEnd: 'flat' });
}

/** Potence plongeur : la queue monte bien au-dessus du jeu de direction, puis part à l'équerre jusqu'au cintre. */
function stem(b: MeshBuilder) {
  // Les deux écrous du jeu de direction.
  band(b, HEAD_TOP.clone().addScaledVector(STEER_UP, 0.004), STEER_UP, 0.019, 0.008);
  band(b, HEAD_TOP.clone().addScaledVector(STEER_UP, 0.015), STEER_UP, 0.0175, 0.012);
  const elbow = CLAMP.y;
  bent(
    b,
    [HEAD_TOP.clone(), HEAD_TOP.clone().addScaledVector(STEER_UP, 0.032), V(0, elbow - 0.006, 0.376), V(0, elbow, 0.388), V(0, elbow, 0.43), CLAMP.clone()],
    0.0112,
    REGION.chrome,
    { samples: 60, ds: 0.006, radial: 16 },
  );
  // La vis du plongeur.
  pipe(b, [V(0, elbow + 0.006, 0.3755), V(0, elbow + 0.016, 0.3725)], 0.0065, 0.0065, REGION.chrome, { radial: 6, front: X, caps: 'pole' });
  // Le collier de la potence et le renflement du cintre.
  band(b, CLAMP, X, 0.0163, 0.022);
  band(b, CLAMP, X, 0.0131, 0.056);
}

function handlebar(b: MeshBuilder) {
  pipe(b, [V(TAPE_FROM, CLAMP.y, CLAMP.z), V(-TAPE_FROM, CLAMP.y, CLAMP.z)], BAR_R, BAR_R, REGION.chrome, { front: Y });
  for (const side of [1, -1]) {
    const line = halfBar(TAPE_FROM).map((p) => V(side * p.x, p.y, p.z));
    bent(b, line, TAPE_R, REGION.tape, { samples: 160, ds: 0.01, radial: 14, front: Y });
    const end = line[line.length - 1]!;
    const back = end.clone().sub(line[line.length - 2]!).normalize();
    // Le dernier tour de guidoline et le bouchon.
    pipe(b, [end.clone().addScaledVector(back, -0.008), end.clone().addScaledVector(back, 0.001)], TAPE_R + 0.0007, TAPE_R + 0.0007, REGION.tape, { front: Y });
    pipe(b, [end, end.clone().addScaledVector(back, 0.005)], TAPE_R - 0.001, TAPE_R - 0.001, REGION.chrome, { front: Y, caps: 'pole' });
    pipe(b, [V(side * TAPE_FROM, CLAMP.y, CLAMP.z), V(side * (TAPE_FROM + 0.007), CLAMP.y, CLAMP.z)], TAPE_R + 0.0008, TAPE_R + 0.0008, REGION.tape, { front: Y });
  }
}

/* ---------- Cocottes et leviers ---------- */

/** L'axe du levier : la cocotte et la lame sont dessinées autour de lui, comme sur une photo de profil, puis inclinées. */
export const PIVOT = V(0, 0.854, 0.653);
/** De combien l'ensemble penche sur le cintre : la corne monte, la lame descend vers l'avant. */
const TILT = (27 * Math.PI) / 180;
const FORWARD = V(0, Math.sin(TILT), Math.cos(TILT));
const UP = V(0, Math.cos(TILT), -Math.sin(TILT));
/** Le point à `dz` devant et `dy` au-dessus de l'axe du levier, dans le repère penché, à l'abscisse `x`. */
const at = (x: number, dz: number, dy: number) => V(x, PIVOT.y, PIVOT.z).addScaledVector(FORWARD, dz).addScaledVector(UP, dy);

/** Profil de la gomme, d'arrière en avant : [dz, dessus, dessous, demi-largeur]. Dos creusé, puis la corne. */
const HOOD = [
  [-0.056, 0.019, -0.008, 0.013],
  [-0.05, 0.022, -0.0145, 0.0156],
  [-0.041, 0.0198, -0.015, 0.016],
  [-0.031, 0.0178, -0.013, 0.015],
  [-0.022, 0.0182, -0.0098, 0.0138],
  [-0.014, 0.022, -0.0078, 0.0127],
  [-0.007, 0.029, -0.006, 0.0116],
  [0, 0.0355, -0.002, 0.01],
  [0.006, 0.04, 0.011, 0.0082],
  [0.01, 0.0392, 0.02, 0.0072],
] as const;

/** Une courbe d'un seul jet par les points `[position, valeur]` (Hermite) : sans les paliers que des clés lissées laissent voir. */
function smoothBy(points: readonly (readonly [number, number])[]): (u: number) => number {
  const slope = points.map((_, i) => {
    const [u0, v0] = points[Math.max(0, i - 1)]!;
    const [u1, v1] = points[Math.min(points.length - 1, i + 1)]!;
    return (v1 - v0) / (u1 - u0);
  });
  return (u) => {
    let i = 0;
    while (i < points.length - 2 && u > points[i + 1]![0]) i++;
    const [u0, v0] = points[i]!;
    const [u1, v1] = points[i + 1]!;
    const h = u1 - u0;
    const t = Math.min(1, Math.max(0, (u - u0) / h));
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * v0 + (t3 - 2 * t2 + t) * h * slope[i]! + (-2 * t3 + 3 * t2) * v1 + (t3 - t2) * h * slope[i + 1]!;
  };
}

/** La taille de la gomme, par rapport à la cote relevée. */
const HOOD_SIZE = 1.14;

/** La gomme de la cocotte, qui enveloppe le cintre, l'écrou de l'axe du levier et la butée de gaine sur la corne. */
function classicHood(b: MeshBuilder, side: 1 | -1) {
  const x = side * DROP_X;
  const column = (k: 1 | 2 | 3) => smoothBy(HOOD.map((p) => [p[0], p[k]] as const));
  const [top, bottom, half] = [column(1), column(2), column(3)];
  const z0 = HOOD[0][0] * HOOD_SIZE;
  const length = HOOD[HOOD.length - 1]![0] * HOOD_SIZE - z0;
  b.sweep({
    path: curve((t) => at(x, z0 + t * length, 0), 2),
    ds: 0.0038,
    sCuts: [0.0015, 0.004, length - 0.004, length - 0.0015],
    radial: 26,
    front: UP,
    section: (s, th) => {
      const u = (z0 + s) / HOOD_SIZE;
      const k = roundEnds(s, 0, length, 0.007, 0.0035);
      const h = ((top(u) - bottom(u)) / 2) * HOOD_SIZE * k;
      const w = half(u) * HOOD_SIZE * k;
      const [up, across] = oval(th, h, h, w, w, 2.6);
      return [up + ((top(u) + bottom(u)) / 2) * HOOD_SIZE, across];
    },
    region: REGION.gum,
    capStart: 'pole',
    capEnd: 'pole',
  });
  // L'écrou de l'axe et sa vis, le rivet du collier : de chaque côté.
  for (const s of [1, -1]) {
    pipe(b, [at(x + s * 0.01, 0, -0.001), at(x + s * 0.0128, 0, -0.001)], 0.0072, 0.0066, REGION.chrome, { radial: 14, front: Y, caps: 'pole' });
    pipe(b, [at(x + s * 0.0126, 0, -0.001), at(x + s * 0.0138, 0, -0.001)], 0.0022, 0.0022, REGION.rubber, { radial: 8, front: Y, caps: 'pole' });
    pipe(b, [at(x + s * 0.0138, -0.024, 0.004), at(x + s * 0.0168, -0.024, 0.004)], 0.0032, 0.0028, REGION.chrome, { radial: 10, front: Y, caps: 'pole' });
  }
  // La butée de gaine, au sommet de la corne.
  pipe(b, [at(x, 0.0052, 0.043), at(x, 0.0052, 0.053)], 0.0045, 0.004, REGION.chrome, { radial: 10, front: X, caps: 'pole' });
}

/** La lame, de l'axe à sa pointe : [dz, dy, demi-épaisseur, demi-largeur]. Large en haut, creusée, effilée. */
const BLADE = [
  [0.0028, 0.006, 0.0085, 0.0088],
  [0.0028, -0.012, 0.0082, 0.0102],
  [0.0022, -0.032, 0.0056, 0.0098],
  [-0.0019, -0.05, 0.0046, 0.009],
  [-0.0067, -0.065, 0.0045, 0.0081],
  [-0.0136, -0.079, 0.0044, 0.0072],
  [-0.0216, -0.093, 0.004, 0.0065],
  [-0.0255, -0.104, 0.0034, 0.0058],
  [-0.0228, -0.113, 0.003, 0.0048],
] as const;

/** La largeur de la lame, par rapport à la cote relevée. */
const BLADE_BROAD = 1.12;

/** Levier en aluminium percé : une rangée de trous sur chaque flanc, deux devant dans le bas de la lame. */
function lever(b: MeshBuilder, side: 1 | -1) {
  const x = side * DROP_X;
  const spline = new CatmullRomCurve3(BLADE.map(([dz, dy]) => at(x, dz, dy)), false, 'centripetal');
  const path = curve((t) => spline.getPoint(t), 64);
  const knots = (k: 2 | 3) => smoothBy(BLADE.map((p, i) => [i / (BLADE.length - 1), p[k]] as const));
  const [thick, wide] = [knots(2), knots(3)];
  const end = path.length;
  b.sweep({
    path,
    ds: 0.006,
    // Des tranches serrées au bout : sans elles, le bout arrondi finit en pointe.
    sCuts: [end - 0.005, end - 0.0033, end - 0.0018, end - 0.0006],
    radial: 16,
    front: FORWARD,
    section: (s, th) => {
      const k = roundEnds(s, 0, end, 0, 0.005);
      const t = thick(s / end) * k;
      const w = wide(s / end) * BLADE_BROAD * k;
      return oval(th, t, t, w, w, lerp(2.4, 3.2, s / end));
    },
    region: REGION.chrome,
    capStart: 'flat',
    capEnd: 'pole',
  });
  // Les trous : de petites pastilles sombres, à fleur de la lame.
  const hole = (centre: Vector3, out: Vector3, r: number) =>
    pipe(b, [centre.clone().addScaledVector(out, -0.0008), centre.clone().addScaledVector(out, 0.0008)], r, r, REGION.rubber, { radial: 8, front: Math.abs(out.x) > 0.5 ? Y : X, caps: 'pole' });
  const pos = new Vector3();
  const tan = new Vector3();
  for (let i = 0; i < 8; i++) {
    const u = 0.33 + i * 0.076;
    path.at(u * end, pos, tan);
    // `ahead` : la face avant de la lame, perpendiculaire à son fil, du côté des doigts qui freinent.
    const ahead = new Vector3(1, 0, 0).cross(tan).normalize();
    if (ahead.dot(FORWARD) < 0) ahead.negate();
    const r = lerp(0.0018, 0.0012, i / 7);
    for (const s of [1, -1]) {
      // Devant, le haut de la lame reste lisse ; la face est bombée, le trou suit sa pente.
      if (i >= 2) hole(pos.clone().addScaledVector(ahead, thick(u) * 0.93).add(V(s * wide(u) * BLADE_BROAD * 0.46, 0, 0)), ahead.clone().add(V(s * 0.22, 0, 0)).normalize(), r);
      hole(pos.clone().add(V(s * wide(u) * BLADE_BROAD, 0, 0)), V(s, 0, 0), r);
    }
  }
}

/* ---------- Gaines ---------- */

const CABLE_R = 0.0025;

/** Potence, cintre guidoliné, cocottes, leviers et gaines. */
export function cockpit(b: MeshBuilder, { fork, rear, along, topFront }: CableRuns) {
  stem(b);
  handlebar(b);
  for (const side of [1, -1] as const) {
    classicHood(b, side);
    lever(b, side);
  }
  const from = (side: 1 | -1) => at(side * DROP_X, 0.0052, 0.051);
  const cable = (points: Vector3[]) => bent(b, points, CABLE_R, REGION.rubber, { samples: 96, radial: 6 });
  // Devant : de la corne gauche à l'étrier, en grande boucle.
  cable([from(1), V(0.199, 0.958, 0.605), V(0.165, 0.982, 0.565), V(0.095, 0.972, 0.532), V(0.042, 0.918, 0.515), V(0.024, 0.83, 0.502), fork.clone().add(V(0.006, 0.018, 0.018))]);
  // Derrière : de la corne droite au tube horizontal, puis couchée sur lui jusqu'au frein.
  cable([from(-1), V(-0.199, 0.968, 0.6), V(-0.165, 0.998, 0.54), V(-0.09, 0.982, 0.45), V(-0.035, 0.925, 0.375), V(-0.008, along + 0.012, topFront - 0.045), V(-0.003, along, 0.2), V(-0.003, along, -0.11), V(-0.012, along - 0.012, -0.19), rear.clone().add(V(-0.012, 0.085, -0.002)), rear.clone().add(V(-0.012, 0.028, 0))]);
  // La butée de gaine et le câble nu, jusque dans l'étrier.
  pipe(b, [rear.clone().add(V(-0.012, 0.031, 0)), rear.clone().add(V(-0.012, 0.018, 0))], 0.0042, 0.0042, REGION.chrome, { radial: 10, front: X, caps: 'pole' });
  pipe(b, [rear.clone().add(V(-0.012, 0.02, 0)), rear.clone().add(V(-0.008, 0.002, 0))], 0.001, 0.001, REGION.chrome, { radial: 6, front: X });
}
