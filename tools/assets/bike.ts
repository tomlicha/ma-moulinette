/**
 * Vélo de route aéro, taille M, aux cotes d'un vrai : roues de 700 × 28, jantes de 55 mm, 20 et 24 rayons, cassette de
 * douze pignons (11-34), disques de 160 mm avec leurs étriers, cadre moulé d'un seul tenant et poste de pilotage
 * intégré (`bike-monocoque.ts`), sans câble ni gaine apparents. Seuls les plateaux gardent leur denture grossie. Les
 * appuis du cycliste (selle, cocottes, pédalier) ne bougent pas.
 */
import { CatmullRomCurve3, Vector3 } from 'three';
import { BIKE_NODE, REGION } from '../../src/render/core/asset-contract.ts';
import type { BikeFit } from '../../src/render/riders/rider-pose.ts';
import { bakeAo } from './ao.ts';
import { BAR_CENTER, BB, forwardPerp, FRONT_AXLE, HEAD_BOTTOM, REAR_AXLE, SADDLE_CLAMP, SEAT_CLUSTER, SEAT_DIR, STEER_FWD, STEER_UP, TIRE_HALF, TIRE_R } from './bike-geometry.ts';
import { cockpit, monocoque } from './bike-monocoque.ts';
import { GlbWriter } from './gltf.ts';
import { circle, curve, keys, loop, MeshBuilder, oval, polyline, roundEnds, smooth, type SectionPoint } from './mesh.ts';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const X = V(1, 0, 0);
const Y = V(0, 1, 0);
const Z = V(0, 0, 1);

/* ---------- Géométrie (m), le reste dans bike-geometry.ts ---------- */

export const CRANK = 0.1725;
export const PEDAL_X = 0.1;
/** Écart des cocottes à l'axe du vélo. */
export const HOOD_X = 0.205;

export const BIKE_FIT: BikeFit = {
  saddle: { x: 0, y: SADDLE_CLAMP.y + 0.035, z: SADDLE_CLAMP.z - 0.07 },
  hoodL: { x: HOOD_X, y: 0.892, z: 0.588 },
  hoodR: { x: -HOOD_X, y: 0.892, z: 0.588 },
  bb: { x: BB.x, y: BB.y, z: BB.z },
  crankLength: CRANK,
  pedalHalfWidth: PEDAL_X,
};

/* ---------- Profils ---------- */

/** Profil d'aile tronqué (Kamm) : bord d'attaque rond devant, queue coupée derrière. */
export function airfoil(th: number, front: number, back: number, half: number): SectionPoint {
  const [a, b] = oval(th, front, back, half, half, 2.2);
  return [Math.max(a, -back * 0.8), b];
}

interface TubeOpts {
  front?: Vector3;
  region: number | ((s: number, th: number) => number);
  section: (t: number, th: number) => SectionPoint;
  ds?: number;
  radial?: number;
  caps?: 'pole' | 'flat' | 'open';
  sCuts?: number[];
  thetaCuts?: number[];
  mirror?: 1 | -1;
}

/** Tube droit ou coudé ; la section reçoit la position relative `t` ∈ [0, 1]. */
export function tube(b: MeshBuilder, points: Vector3[], o: TubeOpts) {
  const path = polyline(points, 0.03);
  const len = path.length;
  const dir = points[points.length - 1]!.clone().sub(points[0]!).normalize();
  b.sweep({
    path,
    ds: o.ds ?? 0.02,
    radial: o.radial ?? 16,
    front: o.front ?? forwardPerp(dir),
    mirror: o.mirror,
    sCuts: o.sCuts?.map((t) => t * len),
    thetaCuts: o.thetaCuts,
    section: (s, th) => o.section(s / len, th),
    region: typeof o.region === 'number' ? o.region : (s, th) => (o.region as (s: number, th: number) => number)(s / len, th),
    capStart: o.caps ?? 'flat',
    capEnd: o.caps ?? 'flat',
  });
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/* ---------- Cadre, fourche, poste de pilotage, selle ---------- */

export async function frame(): Promise<MeshBuilder> {
  const b = new MeshBuilder();
  await monocoque(b);

  // Tige de selle aéro en carbone, et son collier.
  tube(b, [SEAT_CLUSTER.clone().addScaledVector(SEAT_DIR, 0.01), SADDLE_CLAMP.clone().addScaledVector(SEAT_DIR, -0.004)], {
    region: (t) => (t < 0.08 ? REGION.frameAlt : REGION.carbon),
    sCuts: [0.08],
    section: (_t, th) => airfoil(th, 0.018, 0.044, 0.0145),
    ds: 0.03,
    radial: 16,
    caps: 'flat',
  });

  // Bidon et porte-bidon sur le tube diagonal.
  const dtA = HEAD_BOTTOM.clone().add(V(0, 0.03, -0.016));
  const dtB = BB.clone().add(V(0, 0.012, 0.012));
  const dt = dtB.clone().sub(dtA).normalize();
  const dtUp = forwardPerp(dt).negate();
  const bottleA = dtA.clone().lerp(dtB, 0.32).addScaledVector(dtUp, 0.071);
  const bottleB = bottleA.clone().addScaledVector(dt, 0.2);
  tube(b, [bottleA, bottleB], {
    front: dtUp,
    region: (t) => (t < 0.12 ? REGION.frame : t > 0.55 && t < 0.62 ? REGION.frameAlt : REGION.decal),
    sCuts: [0.12, 0.55, 0.62],
    section: (t, th) => {
      const r = keys([[0, 0.012], [0.08, 0.016], [0.12, 0.033], [0.9, 0.034], [1, 0.031]])(t);
      return oval(th, r, r, r, r, 2).map((v) => v * roundEnds(t, 0, 1, 0.0, 0.03)) as SectionPoint;
    },
    ds: 0.02,
    radial: 18,
    caps: 'pole',
  });

  await cockpit(b);
  bar(b);
  for (const side of [1, -1] as const) hood(b, side);
  saddle(b);
  frontDerailleur(b);
  rearDerailleur(b);
  chain(b);
  calipers(b);
  return b;
}

/**
 * Étrier hydraulique posé à plat, comme sur les vélos de course : deux demi-coques qui enjambent le disque, réunies par un
 * pont au-dessus de sa piste, avec le bouchon du piston, les vis de fixation et sa patte vers le cadre.
 */
export function calipers(b: MeshBuilder) {
  const caliper = (axle: Vector3, x: number, toward: Vector3, mount: Vector3) => {
    const a0 = Math.atan2(toward.z, toward.y);
    const at = (a: number, r: number, dx = 0) => axle.clone().add(V(x + dx, r * Math.cos(a), r * Math.sin(a)));
    const shell = (dx: number, r: number, span: number, out: number, inn: number, half: number) => {
      const path = curve((t) => at(a0 + (t - 0.5) * span, r, dx), 12);
      b.sweep({
        path,
        ds: 0.01,
        radial: 12,
        front: toward.clone().normalize(),
        section: (s, th) => oval(th, out, inn, half, half, 3.5).map((v) => v * roundEnds(s, 0, path.length, 0.01)) as SectionPoint,
        region: REGION.carbon,
        capStart: 'pole',
        capEnd: 'pole',
      });
    };
    for (const side of [1, -1]) shell(side * 0.0085, 0.0755, 0.82, 0.012, 0.011, 0.0055);
    shell(0, 0.087, 0.5, 0.005, 0.0045, 0.009);
    // Une pièce ronde posée sur la face visible (côté `x` positif).
    const stud = (a: number, r: number, size: number, proud: number, region: number) =>
      tube(b, [at(a, r, 0.012), at(a, r, 0.014 + proud)], { front: Y, region, section: (_t, th) => oval(th, size, size, size, size), ds: 1, radial: 10 });
    stud(a0, 0.0755, 0.009, 0.0008, REGION.alloy);
    stud(a0, 0.0755, 0.0065, 0.0018, REGION.carbon);
    stud(a0, 0.0755, 0.0028, 0.0028, REGION.chrome);
    for (const end of [-1, 1]) stud(a0 + end * 0.27, 0.071, 0.0042, 0.003, REGION.chrome);
    tube(b, [at(a0, 0.07, 0.0105), mount], { front: X, region: REGION.carbon, section: (_t, th) => oval(th, 0.007, 0.007, 0.007, 0.007), ds: 0.02, radial: 8 });
  };
  // Devant : derrière le fourreau gauche. Derrière : sur la base gauche.
  const behindFork = STEER_UP.clone().multiplyScalar(0.85).addScaledVector(STEER_FWD, -0.52);
  // La patte finit au cœur du fourreau : arrêtée sur son bord, son bout rond ressortait.
  caliper(FRONT_AXLE, FRONT_ROTOR_X, behindFork, V(0.057, FRONT_AXLE.y + 0.064, FRONT_AXLE.z - 0.036));
  caliper(REAR_AXLE, REAR_ROTOR_X, V(0, 0.36, 0.93), V(0.064, REAR_AXLE.y - 0.006, REAR_AXLE.z + 0.068));
}

/** Cintre complet d'une extrémité de cintre à l'autre : dessus aplati en carbone, cocottes et cintre guidoliné. */
function bar(b: MeshBuilder) {
  const drop = (side: number) =>
    [
      V(side * 0.199, 0.728, 0.47),
      V(side * 0.203, 0.727, 0.53),
      V(side * 0.205, 0.735, 0.578),
      V(side * 0.206, 0.76, 0.61),
      V(side * 0.206, 0.798, 0.622),
      V(side * 0.205, 0.835, 0.603),
      V(side * 0.203, 0.85, 0.565),
      V(side * 0.198, 0.85, 0.52),
      V(side * 0.18, BAR_CENTER.y, BAR_CENTER.z + 0.006),
    ];
  const left = drop(1);
  const right = drop(-1).reverse();
  const pts = [...left, ...right];
  const path = polyline(pts, 0.02);
  // Abscisses des deux coins du dessus de cintre.
  let acc = 0;
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push((acc += pts[i]!.distanceTo(pts[i - 1]!)));
  const topA = cum[left.length - 1]!;
  const topB = cum[left.length]!;
  const flat = (s: number) => smooth(topA - 0.03, topA + 0.01, s) * (1 - smooth(topB - 0.01, topB + 0.03, s));
  b.sweep({
    path,
    ds: 0.018,
    radial: 12,
    front: Y,
    sCuts: [topA - 0.035, topB + 0.035],
    section: (s, th) => {
      const k = flat(s);
      // Sur le dessus, la section s'aplatit en aile (corde le long du vélo, épaisseur verticale).
      return oval(th, lerp(0.0155, 0.01, k), lerp(0.0155, 0.01, k), lerp(0.0155, 0.026, k), lerp(0.0155, 0.021, k), lerp(2, 2.4, k));
    },
    region: (s) => (s > topA - 0.035 && s < topB + 0.035 ? REGION.carbon : REGION.tape),
    capStart: 'flat',
    capEnd: 'flat',
  });
}

/**
 * Cocotte : un corps qui enveloppe le coude du cintre, au dessus plat sous la paume, un bec relevé devant les doigts,
 * puis la lame du levier de frein et, derrière elle, la palette des vitesses.
 */
/**
 * Cocotte sur le modèle d'une manette de route à freins à disque : un corps profond qui enveloppe le coude du cintre,
 * creusé sous la paume, un nez haut et arrondi devant les doigts, puis une large lame de frein et sa palette de vitesses.
 */
/** Profil de côté de la cocotte, d'arrière en avant : [z, dessus, dessous, demi-largeur]. */
const HOOD_PROFILE = [
  [0.535, 0.866, 0.85, 0.013],
  [0.552, 0.875, 0.84, 0.018],
  [0.575, 0.878, 0.826, 0.018],
  [0.6, 0.874, 0.818, 0.017],
  [0.625, 0.879, 0.819, 0.0175],
  [0.645, 0.9, 0.826, 0.02],
  [0.662, 0.919, 0.834, 0.022],
  [0.676, 0.914, 0.842, 0.02],
  [0.689, 0.892, 0.86, 0.011],
] as const;
/** Exposant du profil en travers de la cocotte : presque un rectangle aux coins ronds. */
const HOOD_ROUNDNESS = 2.8;
/** Points de la lame de frein, du dessous du nez à son bout recourbé. */
const brakeBlade = (x: number) => [V(x, 0.846, 0.662), V(x, 0.818, 0.671), V(x, 0.784, 0.67), V(x * 1.01, 0.752, 0.664), V(x * 1.025, 0.726, 0.67)];
const hoodAt = (column: 1 | 2 | 3) => keys(HOOD_PROFILE.map((p) => [p[0], p[column]]));

/**
 * Distance signée approchée à la cocotte `side` (corps et lame de frein), en m : de quoi y poser une main.
 * Négative à l'intérieur ; juste à quelques dixièmes de millimètre près de la surface.
 */
export function hoodDistance(side: 1 | -1): (p: Vector3) => number {
  const x = side * HOOD_X;
  const top = hoodAt(1);
  const bottom = hoodAt(2);
  const half = hoodAt(3);
  const z0 = HOOD_PROFILE[0][0];
  const z1 = HOOD_PROFILE[HOOD_PROFILE.length - 1]![0];
  const blade = new CatmullRomCurve3(brakeBlade(x)).getSpacedPoints(12);
  return (p) => {
    const z = Math.min(z1, Math.max(z0, p.z));
    const h = (top(z) - bottom(z)) / 2;
    const w = half(z);
    const cy = (top(z) + bottom(z)) / 2;
    const n = HOOD_ROUNDNESS;
    const q = ((Math.abs(p.y - cy) / h) ** n + (Math.abs(p.x - x) / w) ** n) ** (1 / n);
    const across = (q - 1) * Math.min(h, w);
    const body = Math.hypot(Math.max(across, 0), p.z - z) + Math.min(across, 0);
    let lever = Infinity;
    for (let i = 0; i + 1 < blade.length; i++) {
      const a = blade[i]!;
      const ab = blade[i + 1]!.clone().sub(a);
      const t = Math.min(1, Math.max(0, p.clone().sub(a).dot(ab) / ab.lengthSq()));
      lever = Math.min(lever, p.distanceTo(a.clone().addScaledVector(ab, t)) - lerp(0.0105, 0.008, (i + t) / (blade.length - 1)));
    }
    return Math.min(body, lever);
  };
}

function hood(b: MeshBuilder, side: 1 | -1) {
  const x = side * HOOD_X;
  const top = hoodAt(1);
  const bottom = hoodAt(2);
  const half = hoodAt(3);
  const z0 = HOOD_PROFILE[0][0];
  const z1 = HOOD_PROFILE[HOOD_PROFILE.length - 1]![0];
  const y0 = 0.855;
  const face = 0.67; // au-delà, le capot brillant du nez
  b.sweep({
    path: polyline([V(x, y0, z0), V(x, y0, z1)]),
    ds: 0.0092,
    sCuts: [face - z0],
    radial: 16,
    front: Y,
    section: (s, th) => {
      const z = z0 + s;
      const k = roundEnds(s, 0, z1 - z0, 0.006, 0.008);
      const h = ((top(z) - bottom(z)) / 2) * k;
      const w = half(z) * k;
      const [a, across] = oval(th, h, h, w, w, HOOD_ROUNDNESS);
      return [a + (top(z) + bottom(z)) / 2 - y0, across];
    },
    region: (s) => (s > face - z0 ? REGION.carbon : REGION.rubber),
    capStart: 'pole',
    capEnd: 'pole',
  });
  // Lame de frein brillante, qui part sous le nez et se recourbe en bout ; la palette mate est plaquée derrière.
  const blade = (points: Vector3[], thick: (t: number) => number, wide: (t: number) => number, region: number) => {
    const path = curve((t) => new CatmullRomCurve3(points).getPoint(t), 24);
    b.sweep({
      path,
      ds: 0.012,
      radial: 10,
      front: Z,
      section: (s, th) => {
        const t = s / path.length;
        const k = roundEnds(s, 0, path.length, 0, 0.01);
        return oval(th, thick(t) * k, thick(t) * k, wide(t) * k, wide(t) * k, 2.8);
      },
      region,
      capStart: 'flat',
      capEnd: 'pole',
    });
  };
  blade(
    brakeBlade(x),
    keys([[0, 0.0125], [0.25, 0.013], [0.65, 0.011], [1, 0.0085]]),
    keys([[0, 0.0125], [0.25, 0.0085], [1, 0.0072]]),
    REGION.carbon,
  );
  blade(
    [V(x - side * 0.003, 0.82, 0.66), V(x - side * 0.004, 0.793, 0.657), V(x - side * 0.004, 0.758, 0.652)],
    () => 0.0035,
    keys([[0, 0.0075], [0.5, 0.0115], [1, 0.0075]]),
    REGION.tape,
  );
}

/**
 * Selle courte d'une seule coque (bec plat, troussequin un peu relevé, flancs qui retombent, dessous en carbone), deux
 * rails d'un seul jet qui entrent dans la coque à chaque bout, et un chariot compact qui les serre en haut de la tige.
 * La hauteur au point d'assise ne change pas, et le dessus reste mince : plus épais, il traverserait le cuissard.
 */
export function saddle(b: MeshBuilder, { wide = 0.071, under: below = REGION.carbon as number, rails = REGION.carbon as number } = {}) {
  const top = SADDLE_CLAMP.y + 0.035;
  const NOSE = -0.085;
  const TAIL = -0.335;
  const zAt = (t: number) => lerp(NOSE, TAIL, t);
  // Des courbes d'un seul jet : des paliers entre clés se voient comme des bosses.
  const roof = (t: number) => top + 0.001 - 0.008 * t + 0.014 * t * t;
  const under = (t: number) => top - 0.012 - 0.027 * t + 0.028 * t * t;
  const width = (t: number) => lerp(0.018, wide, smooth(0.22, 0.9, t)) - 0.008 * smooth(0.86, 1, t);
  const middle = (t: number) => (roof(t) + under(t)) / 2;
  const path = polyline(Array.from({ length: 11 }, (_, i) => V(0, middle(i / 10), zAt(i / 10))), 0.012);
  const L = path.length;
  // Sous cet angle, on passe au dessous de la coque.
  const edge = Math.acos(-0.3);
  b.sweep({
    path,
    ds: 0.014,
    radial: 20,
    front: Y,
    // Les bouts arrondis demandent des tranches serrées, sinon ils finissent en biseau.
    sCuts: [0.0015, 0.005, 0.01, L - 0.016, L - 0.008, L - 0.002],
    thetaCuts: [edge, -edge],
    section: (s, th) => {
      const t = s / L;
      const k = roundEnds(s, 0, L, 0.018, 0.026);
      const half = ((roof(t) - under(t)) / 2) * k;
      const w = width(t);
      const [up, side] = oval(th, half, half, w * k, w * k, 2.6);
      return [up - 0.007 * (side / w) ** 2, side];
    },
    region: (_s, th) => (Math.cos(th) < -0.3 ? below : REGION.saddle),
    capStart: 'pole',
    capEnd: 'pole',
  });
  // Rails : du bec au troussequin, à plat dans le chariot.
  const flat = SADDLE_CLAMP.y + 0.004;
  for (const side of [1, -1]) {
    tube(b, [V(side * 0.007, under(0.1) + 0.004, zAt(0.1)), V(side * 0.019, flat, -0.168), V(side * 0.022, flat, -0.245), V(side * 0.03, under(0.9) + 0.003, zAt(0.9))], {
      front: Y,
      region: rails,
      section: (_t, th) => oval(th, 0.0038, 0.0038, 0.0038, 0.0038),
      ds: 0.016,
      radial: 6,
      caps: 'open',
    });
  }
  // Chariot : deux joues en une, dans l'axe de la tige.
  tube(b, [V(0, SADDLE_CLAMP.y + 0.002, -0.171), V(0, SADDLE_CLAMP.y + 0.002, -0.239)], {
    front: Y,
    region: REGION.carbon,
    section: (t, th) => oval(th, 0.008, 0.017, 0.028, 0.028, 4).map((v) => v * roundEnds(t, 0, 1, 0.1)) as SectionPoint,
    ds: 0.009,
    radial: 16,
    caps: 'pole',
  });
}

/** Dérailleur avant, côté droit, sur le tube de selle. */
export function frontDerailleur(b: MeshBuilder, region: number = REGION.carbon) {
  const fd = BB.clone().addScaledVector(SEAT_DIR, 0.155);
  tube(b, [fd.clone().add(V(-0.012, 0, 0.02)), fd.clone().add(V(-0.078, -0.012, 0.035))], {
    front: Z,
    region,
    section: (t, th) => oval(th, 0.03, 0.03, 0.009, 0.009, 4).map((v) => v * roundEnds(t, 0, 1, 0.12)) as SectionPoint,
    ds: 0.012,
    radial: 14,
    caps: 'pole',
  });
}

/** Dérailleur arrière : corps, chape et galets, sous le pignon engagé. */
export function rearDerailleur(b: MeshBuilder, region: number = REGION.carbon) {
  const x = CHAIN_REAR_X;
  const hanger = V(-0.066, REAR_AXLE.y - 0.025, REAR_AXLE.z - 0.005);
  tube(b, [hanger, V(x - 0.022, REAR_AXLE.y - 0.062, REAR_AXLE.z - 0.035), V(x - 0.012, REAR_AXLE.y - 0.08, REAR_AXLE.z - 0.012)], {
    front: X,
    region,
    section: (t, th) => oval(th, 0.012, 0.012, 0.016, 0.016, 3).map((v) => v * roundEnds(t, 0, 1, 0.06)) as SectionPoint,
    ds: 0.012,
    radial: 12,
    caps: 'pole',
  });
  for (const [y, z] of PULLEYS) {
    tube(b, [V(x - 0.003, y, z), V(x + 0.003, y, z)], {
      front: Z,
      region: REGION.alloy,
      section: (_t, th) => oval(th, 0.019, 0.019, 0.019, 0.019),
      ds: 0.01,
      radial: 12,
    });
  }
  const [[ya, za], [yb, zb]] = PULLEYS;
  tube(b, [V(x - 0.007, ya + 0.004, za), V(x - 0.007, yb - 0.004, zb)], {
    front: X,
    region,
    section: (t, th) => oval(th, 0.002, 0.002, 0.016, 0.016, 4).map((v) => v * roundEnds(t, 0, 1, 0.15)) as SectionPoint,
    ds: 0.01,
    radial: 12,
    caps: 'pole',
  });
}

const PULLEYS: [number, number][] = [
  [REAR_AXLE.y - 0.072, REAR_AXLE.z - 0.012],
  [REAR_AXLE.y - 0.14, REAR_AXLE.z + 0.002],
];
const RING_OUTER_R = 0.106;
const CHAIN_X = -0.072;

/* Cassette de 12 vitesses : pas d'une chaîne d'un demi-pouce, du plus grand pignon (côté rayons) au plus petit. */
const SPROCKET_TEETH = [34, 30, 27, 24, 21, 19, 17, 15, 14, 13, 12, 11];
const sprocketRadius = (teeth: number) => (teeth * 0.0127) / (2 * Math.PI);
const CASSETTE_X = -0.024;
const SPROCKET_STEP = 0.0031;
const SPROCKET_THICK = 0.0018;
/** Pignon engagé : le 17 dents. */
const ENGAGED = SPROCKET_TEETH.indexOf(17);
const COG_R = sprocketRadius(SPROCKET_TEETH[ENGAGED]!);
const CHAIN_REAR_X = CASSETTE_X - ENGAGED * SPROCKET_STEP - SPROCKET_THICK / 2;
/** Où commence une roue libre de `teeth` pignons pour que son 17 dents tombe sur la chaîne. */
export const freewheelX = (teeth: readonly number[]) => CHAIN_REAR_X + teeth.indexOf(17) * SPROCKET_STEP + SPROCKET_THICK / 2;

/** Chaîne : boucle plateau, pignon, galets ; fins maillons en alternance de couleur, au pas d'un demi-pouce. */
export function chain(b: MeshBuilder) {
  const arc = (x: number, c: Vector3, r: number, a0: number, a1: number, n: number) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const a = a0 + ((a1 - a0) * i) / n;
      return V(x, c.y + r * Math.cos(a), c.z + r * Math.sin(a));
    });
  const [[ya, za], [yb, zb]] = PULLEYS;
  const x = CHAIN_REAR_X;
  const pts = [
    ...arc(CHAIN_X, BB, RING_OUTER_R, 0, Math.PI * 0.95, 14), // demi-tour avant du plateau, de haut en bas
    V(x, yb - 0.021, zb + 0.004), // vers le galet inférieur
    ...arc(x, V(0, yb, zb), 0.021, Math.PI, Math.PI * 1.5, 4),
    ...arc(x, V(0, ya, za), 0.021, Math.PI * 0.5, 0, 4).slice(1), // remonte vers le galet supérieur
    ...arc(x, REAR_AXLE, COG_R, Math.PI * 1.15, Math.PI * 2, 8), // enroule le pignon par l'arrière
  ];
  const path = loop(pts, 0.006);
  const pitch = 0.0254 / 2;
  const cuts: number[] = [];
  for (let s = pitch; s < path.length; s += pitch) cuts.push(s);
  b.sweep({
    path,
    ds: pitch,
    sCuts: cuts,
    radial: 6,
    front: Y,
    section: (_s, th) => oval(th, 0.0042, 0.0042, 0.0027, 0.0027, 5),
    region: (s) => (Math.floor(s / pitch) % 2 === 0 ? REGION.chain : REGION.steel),
  });
}

/* ---------- Roues (repère local : moyeu à l'origine, axe X) ---------- */

const FRONT_ROTOR_X = 0.038;
const REAR_ROTOR_X = 0.055;

/** Pneu de 28 mm. */
export function tyreRing(b: MeshBuilder) {
  const O = V(0, 0, 0);
  const tireC = TIRE_R - TIRE_HALF;
  b.sweep({
    path: circle(O, X, Y, tireC),
    ds: (2 * Math.PI * tireC) / 72,
    radial: 12,
    front: Y,
    section: (_s, th) => oval(th, TIRE_HALF, TIRE_HALF, TIRE_HALF, TIRE_HALF, 2.1),
    region: REGION.rubber,
  });
}

export function wheel(rear: boolean): MeshBuilder {
  const b = new MeshBuilder();
  tyreRing(b);
  roadRim(b);
  hubShell(b, rear);
  roadSpokes(b, rear);
  rotor(b, rear);
  if (rear) cassette(b);
  return b;
}

/** La jante d'origine, des deux roues (et de celles du vélo de triathlon, sans pièce au choix). */
export function roadRim(b: MeshBuilder) {
  const O = V(0, 0, 0);
  // Jante de 55 mm : profil en U arrondi, liseré de la couleur du cadre près du pneu, marquage en blocs clairs.
  const rimC = 0.2865;
  const depth = 0.0275;
  const L = 2 * Math.PI * rimC;
  const halfW = keys([[-depth, 0.006], [-0.012, 0.012], [0.012, 0.0142], [depth, 0.0125]]);
  const band = (c: number) => c > 0.6 && c < 0.8;
  const blocks: [number, number][] = [];
  for (const start of [0.07, 0.57]) for (let k = 0; k < 4; k++) blocks.push([(start + k * 0.044) * L, (start + k * 0.044 + 0.034) * L]);
  const logo = (s: number, c: number) => c > -0.5 && c < 0.2 && blocks.some(([a, z]) => s >= a && s <= z);
  const thetaFor = (c: number) => Math.acos(c);
  b.sweep({
    path: circle(O, X, Y, rimC),
    ds: L / 96,
    sCuts: blocks.flat(),
    radial: 14,
    thetaCuts: [0.6, 0.8, -0.5, 0.2].flatMap((c) => [thetaFor(c), -thetaFor(c)]),
    front: Y,
    section: (_s, th) => {
      const c = Math.cos(th);
      const a = depth * c;
      return [a, halfW(a) * Math.sign(Math.sin(th)) * Math.pow(Math.abs(Math.sin(th)), 0.7)];
    },
    region: (s, th) => {
      const c = Math.cos(th);
      if (band(c)) return REGION.frame;
      return logo(s, c) ? REGION.decal : REGION.carbon;
    },
  });
}

/** Rayons plats et fins, alternés d'une flasque à l'autre : 20 devant, 24 derrière. */
export function roadSpokes(b: MeshBuilder, rear: boolean) {
  const { flangeL, flangeR } = flanges(rear);
  const n = rear ? 24 : 20;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const side = i % 2 === 0 ? 1 : -1;
    const dir = V(0, Math.cos(a), Math.sin(a));
    const tangentialOffset = V(0, -Math.sin(a), Math.cos(a)).multiplyScalar(side * 0.008);
    const flange = side > 0 ? flangeL : flangeR;
    tube(b, [dir.clone().multiplyScalar(0.026).add(V(side * flange, 0, 0)).add(tangentialOffset), dir.clone().multiplyScalar(0.261).add(V(side * 0.003, 0, 0))], {
      front: X,
      region: REGION.carbon,
      section: (_t, th) => oval(th, 0.0009, 0.0009, 0.0018, 0.0018, 2.6),
      ds: 1,
      radial: 6,
      caps: 'open',
    });
  }
}

/** Écart des flasques de chaque côté : rapprochées à droite à l'arrière, pour laisser place à la cassette. */
export const flanges = (rear: boolean) => ({ flangeL: rear ? 0.048 : 0.032, flangeR: rear ? 0.019 : 0.032 });

/** Moyeu : un corps et ses deux flasques. */
export function hubShell(b: MeshBuilder, rear: boolean, region: number = REGION.carbon) {
  const half = rear ? 0.07 : 0.056;
  const { flangeL, flangeR } = flanges(rear);
  const hub = keys([[-half, 0.008], [-flangeR - 0.008, 0.012], [-flangeR, 0.027], [-flangeR + 0.008, 0.016], [flangeL - 0.008, 0.016], [flangeL, 0.027], [flangeL + 0.008, 0.012], [half, 0.008]]);
  tube(b, [V(-half, 0, 0), V(half, 0, 0)], {
    front: Y,
    region,
    section: (t, th) => {
      const r = hub((2 * t - 1) * half);
      return oval(th, r, r, r, r);
    },
    ds: 0.006,
    radial: 14,
  });
}

/**
 * Disque de frein de 160 mm, côté gauche, en deux pièces comme sur les vélos de course : une piste d'acier clair, percée de
 * lumières et au bord intérieur découpé, rivetée sur une araignée noire à six branches que serre un écrou central.
 */
export function rotor(b: MeshBuilder, rear: boolean) {
  const x = rear ? REAR_ROTOR_X : FRONT_ROTOR_X;
  const axis = V(0, 0, 0);
  const at = (dx: number, a: number, r: number) => V(x + dx, r * Math.cos(a), r * Math.sin(a));
  const turn = Math.PI * 2;
  /** Angle du premier rivet, au bout de la première branche. */
  const first = 0.14;
  // La piste : son bord intérieur descend en languette au droit de chaque rivet.
  const track = Array.from({ length: 48 }, (_, i): [number, number, number] => {
    const a = (i / 48) * turn;
    return [a, 0.08, lerp(0.0665, 0.059, Math.max(0, Math.cos(6 * (a - first))) ** 4)];
  });
  plate(b, axis, x - 0.0009, x + 0.0009, track, 0, REGION.chrome);
  // Les lumières, en biais : peintes sur les deux faces.
  for (let k = 0; k < 18; k++) {
    const a = (k / 18) * turn;
    const corners: [number, number][] = [[a, 0.0705], [a + 0.12, 0.0705], [a + 0.17, 0.0755], [a + 0.05, 0.0755]];
    for (const side of [1, -1]) {
      const quad = corners.map(([ca, r]) => at(side * 0.0011, ca, r));
      if (side > 0) quad.reverse();
      const n = V(side, 0, 0);
      b.addMesh(quad.map((p) => ({ p, n, region: REGION.carbon, skin: { joints: [0], weights: [1] } })), [0, 1, 2, 0, 2, 3]);
    }
  }
  const spider = Array.from({ length: 6 }, (_, k) =>
    ([[-0.26, 0.027], [0.06, 0.0625], [0.22, 0.0625], [0.26, 0.027], [0.52, 0.024]] as const).map(([a, r]): [number, number] => [(k / 6) * turn + a, r]),
  ).flat();
  plate(b, axis, x - 0.0006, x + 0.0006, spider, 0.0165, REGION.carbon, { bore: false });
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * turn + first;
    // Le rivet : une rondelle noire et sa tête claire.
    plate(b, at(-x, a, 0.0625), x - 0.0013, x + 0.0013, round(0.0042, 6), 0, REGION.carbon);
    plate(b, at(-x, a, 0.0625), x - 0.0019, x + 0.0019, round(0.0024, 6), 0, REGION.chrome);
  }
  plate(b, axis, x - 0.0036, x + 0.0036, round(0.019, 12), 0.011, REGION.chrome, { bore: false });
}

/** Facettes d'un pignon : serrées dans la cassette, elles ne se voient pas une à une. */
const COG_SIDES = 18;

/**
 * Cassette de douze pignons, côté droit, solidaire de la roue arrière. Vue de la roue, comme une vraie : le grand pignon
 * est une couronne dentée sur une araignée à cinq branches, et ses fenêtres montrent les deux suivants en gradins.
 */
export function cassette(b: MeshBuilder, teeth: readonly number[] = SPROCKET_TEETH, x0 = CASSETTE_X, region: number = REGION.chrome) {
  const radii = teeth.map(sprocketRadius);
  const axis = V(0, 0, 0);
  const inner = radii[0]! - 0.012;
  plate(b, axis, x0 - SPROCKET_THICK, x0, toothed(teeth[0]!, radii[0]! - 0.0032, radii[0]!, [[0, 0], [0.5, 1]]), inner, region, { bore: false });
  const boss = Math.max(0.022, radii[0]! * 0.4);
  const spider = Array.from({ length: 5 }, (_, k) =>
    ([[-0.38, boss], [-0.14, inner], [0.14, inner], [0.38, boss], [0.63, boss]] as const).map(([a, r]): [number, number] => [(k / 5) * Math.PI * 2 + 0.4 + a, r]),
  ).flat();
  // En retrait d'un cheveu des deux faces de la couronne : à fleur, elles scintilleraient.
  plate(b, axis, x0 - SPROCKET_THICK + 0.0002, x0 - 0.0002, spider, 0.012, region, { bore: false });
  // Les deux pignons suivants, évidés eux aussi, chacun avec l'entretoise qui le sépare du précédent.
  [0.01, 0.011].forEach((width, i) => {
    const k = i + 1;
    const x = x0 - k * SPROCKET_STEP;
    plate(b, axis, x - SPROCKET_THICK, x, round(radii[k]!, COG_SIDES), radii[k]! - width, region, { bore: false });
    const neck = radii[k]! - 0.006;
    tube(b, [V(x + SPROCKET_STEP - SPROCKET_THICK, 0, 0), V(x, 0, 0)], { front: Y, region, section: (_t, th) => oval(th, neck, neck, neck, neck), ds: 1, radial: COG_SIDES, caps: 'open' });
  });
  cogBlock(b, radii.slice(3), x0 - 3 * SPROCKET_STEP, region);
}

/** Les petits pignons, d'un seul bloc : un tube dont le rayon rentre entre deux dentures. */
function cogBlock(b: MeshBuilder, radii: number[], x0: number, region: number) {
  const len = radii.length * SPROCKET_STEP;
  const cuts: number[] = [];
  radii.forEach((_, k) => {
    const s = k * SPROCKET_STEP;
    cuts.push(s, s + 0.0002, s + SPROCKET_THICK, s + SPROCKET_THICK + 0.0002);
  });
  tube(b, [V(x0, 0, 0), V(x0 - len, 0, 0)], {
    front: Y,
    // Son fond, vu par les fenêtres, reste dans l'ombre : les branches et la couronne se détachent dessus.
    region: (t) => (t <= 0 ? REGION.carbon : region),
    sCuts: cuts.map((c) => c / len),
    section: (t, th) => {
      const s = t * len;
      const k = Math.min(radii.length - 1, Math.floor(s / SPROCKET_STEP + 1e-6));
      const inCog = s - k * SPROCKET_STEP >= 0.0001 && s - k * SPROCKET_STEP <= SPROCKET_THICK + 0.0001;
      const r = inCog ? radii[k]! : radii[k]! - 0.006;
      return oval(th, r, r, r, r);
    },
    ds: 0.01,
    radial: COG_SIDES,
  });
  // Le raccord avec le pignon évidé qui précède.
  const neck = radii[0]! - 0.006;
  tube(b, [V(x0 + SPROCKET_STEP - SPROCKET_THICK, 0, 0), V(x0, 0, 0)], { front: Y, region, section: (_t, th) => oval(th, neck, neck, neck, neck), ds: 1, radial: COG_SIDES, caps: 'open' });
}

/* ---------- Pédalier (repère local : axe du pédalier, manivelle gauche vers le haut) ---------- */

/**
 * Plaque découpée, d'axe X, entre `x0` et `x1` : contour en coordonnées polaires (angle, rayon), percée d'un rond de rayon
 * `hole` (ou d'un
 * trou découpé : le troisième nombre d'un point du contour donne le rayon du trou à cet angle). Chaque face a ses propres sommets : les arêtes restent vives, dents et bras nets. `rim` et `bore` disent si le
 * tour extérieur et celui du trou se voient : une paroi cachée par la pièce voisine n'est pas dessinée.
 */
export function plate(b: MeshBuilder, center: Vector3, x0: number, x1: number, outline: [number, number, number?][], hole: number, region: number, { rim = true, bore = true, inward = true } = {}) {
  const at = (x: number, a: number, r: number) => V(x, center.y + r * Math.cos(a), center.z + r * Math.sin(a));
  const face = (p: Vector3[]) => {
    const n = p[1]!.clone().sub(p[0]!).cross(p[2]!.clone().sub(p[0]!));
    if (p.length === 4) n.copy(p[2]!.clone().sub(p[0]!).cross(p[3]!.clone().sub(p[1]!)));
    b.addMesh(p.map((v) => ({ p: v, n: n.normalize(), region, skin: { joints: [0], weights: [1] } })), p.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]);
  };
  outline.forEach(([a0, r0, h0 = hole], i) => {
    const [next, r1, h1 = hole] = outline[(i + 1) % outline.length]!;
    const a1 = next <= a0 ? next + Math.PI * 2 : next;
    if (h0 > 0) {
      // La face tournée vers le cadre (x1) : inutile quand la pièce est posée contre une autre.
      if (inward) face([at(x1, a0, h0), at(x1, a0, r0), at(x1, a1, r1), at(x1, a1, h1)]);
      face([at(x0, a0, h0), at(x0, a1, h1), at(x0, a1, r1), at(x0, a0, r0)]);
      if (bore) face([at(x0, a0, h0), at(x1, a0, h0), at(x1, a1, h1), at(x0, a1, h1)]);
    } else {
      face([at(x1, a0, 0), at(x1, a0, r0), at(x1, a1, r1)]);
      face([at(x0, a0, 0), at(x0, a1, r1), at(x0, a0, r0)]);
    }
    if (rim) face([at(x0, a0, r0), at(x0, a1, r1), at(x1, a1, r1), at(x1, a0, r0)]);
  });
}

export const round = (r: number, n: number): [number, number][] => Array.from({ length: n }, (_, i) => [(i / n) * Math.PI * 2, r]);

/** Denture : `teeth` dents entre le creux et la pointe, chacune décrite par ses points `[fraction du pas, hauteur 0..1]`. */
export const toothed = (teeth: number, valley: number, tip: number, shape: [number, number][]): [number, number][] =>
  Array.from({ length: teeth }, (_, k) => shape.map(([u, h]): [number, number] => [((k + u) / teeth) * Math.PI * 2, lerp(valley, tip, h)])).flat();

/** Araignée : un moyeu et quatre bras à bords parallèles. */
function spider(hub: number, reach: number, half: number, taper: number, samples: number): [number, number][] {
  return Array.from({ length: samples }, (_, i) => {
    const a = (i / samples) * Math.PI * 2;
    const off = ((((a - Math.PI / 4) % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2));
    const d = Math.min(off, Math.PI / 2 - off);
    // La demi-largeur diminue avec le rayon : `half - taper × r`.
    return [a, Math.max(hub, Math.min(reach, half / (Math.sin(d) + taper)))];
  });
}

export function crankset(region: number = REGION.carbon): MeshBuilder {
  const b = new MeshBuilder();
  const O = V(0, 0, 0);
  // Grand plateau (52 dents) : tout noir, un filet métal discret sous la denture.
  plate(b, O, -0.074, -0.07, round(0.1015, 72), 0.072, region, { rim: false });
  plate(b, O, -0.0737, -0.0703, toothed(52, 0.1032, 0.1078, [[0.06, 0], [0.32, 1], [0.64, 1], [0.9, 0]]), 0.1015, region, { bore: false });
  plate(b, O, -0.0745, -0.074, round(0.0962, 48), 0.0938, REGION.alloy, { rim: false, bore: false, inward: false });
  plate(b, O, -0.0752, -0.074, round(0.0875, 48), 0.0835, region, { inward: false });
  // Petit plateau (36 dents), en retrait.
  plate(b, O, -0.0645, -0.0615, toothed(36, 0.0703, 0.0742, [[0.08, 0], [0.36, 1], [0.7, 1]]), 0.052, region);
  // Araignée à quatre bras, en relief devant les plateaux, et ses quatre vis.
  plate(b, O, -0.079, -0.068, spider(0.03, 0.083, 0.017, 0.1, 80), 0, region);
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k / 4) * Math.PI * 2;
    plate(b, V(0, 0.074 * Math.cos(a), 0.074 * Math.sin(a)), -0.0808, -0.079, round(0.0052, 6), 0, REGION.alloy);
  }
  crankArms(b, region);
  return b;
}

/** L'axe et les deux manivelles : gauche vers le haut, droite vers le bas. */
export function crankArms(b: MeshBuilder, region: number = REGION.carbon) {
  tube(b, [V(0.082, 0, 0), V(-0.082, 0, 0)], { front: Y, region: REGION.alloy, section: (_t, th) => oval(th, 0.011, 0.011, 0.011, 0.011), ds: 0.05, radial: 14 });
  // Manivelles plates aux angles adoucis, un œil rond à chaque bout : gauche vers le haut, droite vers le bas.
  for (const side of [1, -1]) {
    const axle = V(side * 0.086, 0, 0);
    const eye = V(side * 0.09, side * CRANK, 0);
    const arm = polyline([axle, eye]);
    const L = arm.length;
    b.sweep({
      path: arm,
      ds: 0.026,
      radial: 12,
      front: Z,
      section: (s, th) => {
        const t = s / L;
        // La taille fine au milieu de la manivelle.
        const w = lerp(0.0185, 0.0125, smooth(0, 0.75, t));
        const x = lerp(0.0085, 0.0068, t);
        return oval(th, w, w, x, x, 4);
      },
      region,
      capStart: 'flat',
      capEnd: 'flat',
    });
    for (const [c, r] of [[axle, 0.0225], [eye, 0.0155]] as const) plate(b, c, c.x - 0.009, c.x + 0.009, round(r, 16), 0, region);
    // Le bouchon de l'axe, sur la face extérieure.
    plate(b, axle, axle.x + side * 0.009 - 0.0012, axle.x + side * 0.009 + 0.0012, round(0.012, 16), 0.005, REGION.alloy);
  }
}

/** Pédale automatique (repère local : centre de la pédale ; `side` = 1 à gauche). */
export function pedal(side: 1 | -1): MeshBuilder {
  const b = new MeshBuilder();
  tube(b, [V(-side * 0.018, 0, 0), V(side * 0.004, 0, 0)], { front: Y, region: REGION.alloy, section: (_t, th) => oval(th, 0.0065, 0.0065, 0.0065, 0.0065), ds: 0.05, radial: 10 });
  const body = polyline([V(side * 0.004, 0.002, -0.042), V(side * 0.004, 0.004, 0.045)]);
  b.sweep({
    path: body,
    ds: 0.008,
    radial: 14,
    front: Y,
    section: (s, th) => {
      const k = roundEnds(s, 0, body.length, 0.01, 0.012);
      return oval(th, 0.011 * k, 0.009 * k, 0.04 * k, 0.04 * k, 3.5);
    },
    region: (s) => (s > body.length * 0.7 ? REGION.alloy : REGION.carbon),
    sCuts: [body.length * 0.7],
    capStart: 'pole',
    capEnd: 'pole',
  });
  return b;
}

/* ---------- Assemblage ---------- */

/**
 * Occlusion ambiante : le cadre est assombri par lui-même et par les roues ; les pièces qui tournent ne le sont que par
 * elles-mêmes, pour que leur ombrage reste juste à tout angle. Chaîne, cassette et disques, très fins et serrés, sont
 * gardés clairs : sinon ils virent au noir.
 */
export function bakeBikeAo({ frame, front, rear, cranks, extras = [] }: BikeMeshes) {
  bakeAo({ mesh: frame }, [{ mesh: frame }, { mesh: front, offset: FRONT_AXLE }, { mesh: rear, offset: REAR_AXLE }]);
  for (const mesh of [front, rear, cranks]) bakeAo({ mesh }, [{ mesh }]);
  // Une option est ombrée par elle-même et par ce qui la porte : la roue arrière, ou le cadre.
  const host = { front, rear, frame };
  for (const { mesh, on } of extras) bakeAo({ mesh }, [{ mesh }, { mesh: host[on] }]);
  for (const mesh of [frame, front, rear, ...extras.map((e) => e.mesh)]) {
    mesh.ao = mesh.ao.map((v, i) => (mesh.regions[i] === REGION.chain || mesh.regions[i] === REGION.steel || mesh.regions[i] === REGION.chrome ? Math.max(v, 0.85) : v));
  }
}

export async function buildBike(out: string) {
  const anchors = [[BIKE_NODE.saddle, BIKE_FIT.saddle], [BIKE_NODE.hoodL, BIKE_FIT.hoodL], [BIKE_NODE.hoodR, BIKE_FIT.hoodR]] as const;
  return writeBike(out, 'bike', { frame: await frame(), front: wheel(false), rear: wheel(true), cranks: crankset() }, anchors);
}

export interface BikeMeshes {
  frame: MeshBuilder;
  front: MeshBuilder;
  rear: MeshBuilder;
  cranks: MeshBuilder;
  /** Des pièces qu'on montre ou non : sur le cadre, ou tournant avec une roue (repère de son moyeu). */
  extras?: readonly { name: string; on: 'frame' | 'front' | 'rear'; mesh: MeshBuilder }[];
}

/** Assemble un vélo selon le contrat (`asset-contract.ts`) : pièces mobiles, pédales, points d'appui. */
export async function writeBike(out: string, name: string, meshes: BikeMeshes, anchors: readonly (readonly [string, { x: number; y: number; z: number }])[]) {
  const w = new GlbWriter();
  const doc = w.doc;
  const scene = doc.createScene(name);
  const root = doc.createNode(name);
  scene.addChild(root);
  const parts: Record<string, number> = {};
  const add = (name: string, mesh: MeshBuilder, translation: Vector3, parent = root) => {
    parts[name] = mesh.triangleCount;
    const node = doc.createNode(name).setMesh(w.mesh(name, mesh)).setTranslation([translation.x, translation.y, translation.z]);
    parent.addChild(node);
    return node;
  };
  const { frame: frameMesh, front, rear, cranks, extras = [] } = meshes;
  bakeBikeAo(meshes);
  add('frame', frameMesh, V(0, 0, 0));
  // Avec des pièces au choix, une roue est un pivot vide qui les porte : la compression des sommets met à l'échelle le nœud
  // d'un maillage.
  const wheelNode = (name: string, mesh: MeshBuilder, axle: Vector3, on: 'front' | 'rear') => {
    if (!extras.some((e) => e.on === on)) return add(name, mesh, axle);
    const pivot = doc.createNode(name).setTranslation([axle.x, axle.y, axle.z]);
    root.addChild(pivot);
    add(`${name}_body`, mesh, V(0, 0, 0), pivot);
    return pivot;
  };
  const wheels = { front: wheelNode(BIKE_NODE.frontWheel, front, FRONT_AXLE, 'front'), rear: wheelNode(BIKE_NODE.rearWheel, rear, REAR_AXLE, 'rear') };
  for (const e of extras) add(e.name, e.mesh, V(0, 0, 0), e.on === 'frame' ? root : wheels[e.on]);
  const cs = add(BIKE_NODE.crankset, cranks, BB);
  // Chaque pédale : un pivot vide sur l'axe, la pièce dans un enfant. La compression des sommets déplace et met à l'échelle
  // le nœud qui porte un maillage ; sur le pivot lui-même, la pédale tournerait autour d'un autre point que son axe.
  for (const [name, side] of [[BIKE_NODE.pedalL, 1], [BIKE_NODE.pedalR, -1]] as const) {
    const pivot = doc.createNode(name).setTranslation([side * PEDAL_X, side * CRANK, 0]);
    cs.addChild(pivot);
    add(`${name}_body`, pedal(side), V(0, 0, 0), pivot);
  }
  for (const [name, p] of anchors) {
    root.addChild(doc.createNode(name).setTranslation([p.x, p.y, p.z]));
  }
  const glb = await w.write(out);
  return { parts, bytes: glb.byteLength };
}
