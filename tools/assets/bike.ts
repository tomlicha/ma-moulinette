/**
 * Vélo de route aéro, taille M, aux cotes d'un vrai : roues de 700 × 28, jantes de 55 mm, 20 et 24 rayons, cassette de
 * douze pignons (11-34), disques de 160 mm avec leurs étriers, cintre intégré et haubans abaissés. Seuls les plateaux
 * gardent leur denture grossie. Les appuis du cycliste (selle, cocottes, pédalier) ne bougent pas.
 */
import { CatmullRomCurve3, Vector3 } from 'three';
import { BIKE_NODE, REGION } from '../../src/render/core/asset-contract.ts';
import type { BikeFit } from '../../src/render/riders/rider-pose.ts';
import { bakeAo } from './ao.ts';
import { GlbWriter } from './gltf.ts';
import { circle, curve, keys, loop, MeshBuilder, oval, polyline, roundEnds, smooth, type SectionPoint } from './mesh.ts';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const X = V(1, 0, 0);
const Y = V(0, 1, 0);
const Z = V(0, 0, 1);

/* ---------- Géométrie (m) ---------- */

const TIRE_R = 0.34; // rayon extérieur du pneu
const TIRE_HALF = 0.014; // demi-largeur d'un pneu de 28 mm
const BB = V(0, 0.27, 0);
const REAR_AXLE = V(0, TIRE_R, -0.405);
const FRONT_AXLE = V(0, TIRE_R, 0.585);
const SEAT_DIR = V(0, Math.sin((73.5 * Math.PI) / 180), -Math.cos((73.5 * Math.PI) / 180));
const STEER_UP = V(0, Math.sin((73 * Math.PI) / 180), -Math.cos((73 * Math.PI) / 180));
/** Perpendiculaire au tube de direction, vers l'avant. */
const STEER_FWD = V(0, -STEER_UP.z, STEER_UP.y);
const HEAD_TOP = V(0, 0.82, 0.385);
const HEAD_BOTTOM = HEAD_TOP.clone().addScaledVector(STEER_UP, -0.15);
const SEAT_CLUSTER = BB.clone().addScaledVector(SEAT_DIR, 0.5);
const SADDLE_CLAMP = BB.clone().addScaledVector(SEAT_DIR, 0.69);
const CRANK = 0.1725;
const PEDAL_X = 0.1;
const STEM_BASE = HEAD_TOP.clone().addScaledVector(STEER_UP, 0.04);
const BAR_CENTER = STEM_BASE.clone().add(V(0, -0.01, 0.11));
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
function airfoil(th: number, front: number, back: number, half: number): SectionPoint {
  const [a, b] = oval(th, front, back, half, half, 2.2);
  return [Math.max(a, -back * 0.8), b];
}

/** Perpendiculaire à `dir` dans le plan du vélo, orientée vers l'avant. */
function forwardPerp(dir: Vector3): Vector3 {
  const p = V(0, dir.z, -dir.y).normalize();
  return p.z < 0 ? p.negate() : p;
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
function tube(b: MeshBuilder, points: Vector3[], o: TubeOpts) {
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

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/* ---------- Cadre, fourche, poste de pilotage, selle ---------- */

/** Courbe lisse passant par `points`. */
function spline(points: Vector3[]) {
  const c = new CatmullRomCurve3(points, false, 'centripetal');
  return curve((t) => c.getPoint(t), 48);
}

/** Tube profilé le long d'une courbe lisse ; la section reçoit la position relative `t` ∈ [0, 1]. */
function blade(
  b: MeshBuilder,
  points: Vector3[],
  o: { front: Vector3; region: number | ((t: number) => number); section: (t: number, th: number) => SectionPoint; ds?: number; radial?: number; sCuts?: number[] },
) {
  const path = spline(points);
  const region = o.region;
  b.sweep({
    path,
    ds: o.ds ?? 0.02,
    radial: o.radial ?? 18,
    front: o.front,
    sCuts: o.sCuts?.map((t) => t * path.length),
    section: (s, th) => o.section(s / path.length, th),
    region: typeof region === 'number' ? region : (s) => region(s / path.length),
    capStart: 'flat',
    capEnd: 'flat',
  });
}

export function frame(): MeshBuilder {
  const b = new MeshBuilder();

  // Tube de direction en sablier, d'un seul tenant avec le tube diagonal et la tête de fourche.
  const htFront = keys([[0, 0.031], [0.5, 0.026], [1, 0.037]]);
  const htBack = keys([[0, 0.052], [0.45, 0.04], [1, 0.06]]);
  const htHalf = keys([[0, 0.027], [0.5, 0.023], [1, 0.032]]);
  tube(b, [HEAD_TOP.clone().addScaledVector(STEER_UP, 0.012), HEAD_BOTTOM.clone().addScaledVector(STEER_UP, -0.012)], {
    front: STEER_FWD,
    region: REGION.frame,
    section: (t, th) => airfoil(th, htFront(t), htBack(t), htHalf(t)),
    ds: 0.015,
    radial: 22,
  });
  // Tube horizontal : plat et large, à peine cintré, évasé aux deux raccords ; bande d'accent vers l'arrière.
  const ttUp = keys([[0, 0.019], [0.2, 0.015], [0.8, 0.013], [1, 0.018]]);
  const ttDown = keys([[0, 0.046], [0.2, 0.021], [0.7, 0.016], [1, 0.032]]);
  const ttHalf = keys([[0, 0.027], [0.25, 0.019], [0.75, 0.016], [1, 0.02]]);
  blade(b, [V(0, 0.801, 0.398), V(0, 0.793, 0.25), V(0, 0.775, 0.06), SEAT_CLUSTER.clone().add(V(0, 0.004, -0.004))], {
    front: Y,
    region: (t) => (t > 0.78 && t < 0.86 ? REGION.frameAlt : REGION.frame),
    sCuts: [0.78, 0.86],
    section: (t, th) => oval(th, ttUp(t), ttDown(t), ttHalf(t), ttHalf(t), 2.8),
    ds: 0.025,
  });
  // Tube diagonal : très profond côté triangle, échancré côté roue, et qui s'élargit jusqu'au boîtier.
  const dtA = HEAD_BOTTOM.clone().add(V(0, 0.028, -0.012));
  const dtB = BB.clone().add(V(0, 0.012, 0.012));
  const dtWheel = keys([[0, 0.027], [0.3, 0.026], [1, 0.037]]);
  const dtInside = keys([[0, 0.064], [0.22, 0.048], [0.7, 0.05], [1, 0.064]]);
  const dtHalf = keys([[0, 0.027], [0.3, 0.027], [0.75, 0.032], [1, 0.043]]);
  tube(b, [dtA, dtB], {
    region: (t, th) => (t > 0.3 && t < 0.66 && Math.abs(Math.abs(th) - Math.PI / 2) < 0.6 ? REGION.decal : REGION.frame),
    sCuts: [0.3, 0.66],
    thetaCuts: [Math.PI / 2 - 0.6, Math.PI / 2 + 0.6, -Math.PI / 2 - 0.6, -Math.PI / 2 + 0.6],
    section: (t, th) => airfoil(th, dtWheel(t), dtInside(t), dtHalf(t)),
    ds: 0.025,
    radial: 22,
    caps: 'open',
  });
  // Tube de selle : large au boîtier, puis creusé autour de la roue arrière.
  const stFront = keys([[0, 0.034], [0.3, 0.023], [1, 0.022]]);
  const stBack = keys([[0, 0.048], [0.2, 0.03], [0.6, 0.03], [1, 0.036]]);
  const stHalf = keys([[0, 0.034], [0.3, 0.021], [0.85, 0.018], [1, 0.022]]);
  tube(b, [BB.clone().addScaledVector(SEAT_DIR, 0.02), SEAT_CLUSTER.clone().addScaledVector(SEAT_DIR, 0.018)], {
    region: REGION.frame,
    section: (t, th) => airfoil(th, stFront(t), stBack(t), stHalf(t)),
    ds: 0.025,
    caps: 'flat',
  });
  // Tige de selle aéro en carbone, et son collier.
  tube(b, [SEAT_CLUSTER.clone().addScaledVector(SEAT_DIR, 0.01), SADDLE_CLAMP.clone().addScaledVector(SEAT_DIR, -0.01)], {
    region: (t) => (t < 0.08 ? REGION.frameAlt : REGION.carbon),
    sCuts: [0.08],
    section: (_t, th) => airfoil(th, 0.017, 0.036, 0.0135),
    ds: 0.03,
    radial: 16,
    caps: 'flat',
  });
  // Boîtier de pédalier, large.
  tube(b, [V(0.044, BB.y, BB.z), V(-0.044, BB.y, BB.z)], {
    front: Z,
    region: REGION.frame,
    section: (t, th) => oval(th, 0.045, 0.045, 0.045, 0.045, 2).map((v) => v * roundEnds(t, 0, 1, 0.1)) as SectionPoint,
    ds: 0.02,
    radial: 20,
    caps: 'pole',
  });

  // Haubans abaissés et bases, par paires.
  for (const side of [1, -1]) {
    const csUp = keys([[0, 0.027], [0.4, 0.017], [1, 0.011]]);
    const csHalf = keys([[0, 0.016], [0.4, 0.012], [1, 0.0095]]);
    blade(b, [V(side * 0.03, BB.y + 0.006, -0.025), V(side * 0.056, 0.291, -0.14), V(side * 0.067, REAR_AXLE.y, REAR_AXLE.z + 0.012)], {
      front: Y,
      region: REGION.frame,
      section: (t, th) => oval(th, csUp(t), csUp(t) * 0.85, csHalf(t), csHalf(t), 2.8),
      ds: 0.035,
      radial: 14,
    });
    const junction = BB.clone().addScaledVector(SEAT_DIR, 0.385);
    const flare = keys([[0, 1.15], [0.2, 1], [1, 1]]);
    blade(
      b,
      [
        junction.clone().add(V(side * 0.012, 0, -0.007)),
        V(side * 0.032, 0.575, -0.185),
        V(side * 0.052, 0.47, -0.29),
        V(side * 0.067, REAR_AXLE.y + 0.012, REAR_AXLE.z + 0.006),
      ],
      {
        front: forwardPerp(junction.clone().sub(REAR_AXLE).normalize()),
        region: REGION.frame,
        section: (t, th) => airfoil(th, lerp(0.012, 0.0095, t) * flare(t), lerp(0.022, 0.014, t) * flare(t), lerp(0.011, 0.0085, t) * flare(t)),
        ds: 0.035,
        radial: 14,
      },
    );
    // Pattes arrière.
    tube(b, [V(side * 0.068, REAR_AXLE.y + 0.024, REAR_AXLE.z + 0.022), V(side * 0.068, REAR_AXLE.y - 0.01, REAR_AXLE.z - 0.005)], {
      front: Z,
      region: REGION.frame,
      section: (t, th) => oval(th, 0.02, 0.02, 0.007, 0.007, 3).map((v) => v * roundEnds(t, 0, 1, 0.25)) as SectionPoint,
      ds: 0.01,
      radial: 12,
      caps: 'pole',
    });
  }

  // Fourche : les fourreaux sortent du tube de direction, s'écartent en tête puis filent vers l'avant (déport).
  const fork = (d: number, f: number, x: number) => HEAD_BOTTOM.clone().addScaledVector(STEER_UP, -d).addScaledVector(STEER_FWD, f).add(V(x, 0, 0));
  for (const side of [1, -1]) {
    const path = [
      fork(-0.012, 0, side * 0.01),
      fork(0.03, 0.001, side * 0.038),
      fork(0.1, 0.003, side * 0.048),
      fork(0.19, 0.012, side * 0.053),
      fork(0.28, 0.028, side * 0.058),
      fork(0.368, 0.0505, side * 0.058),
    ];
    const front = keys([[0, 0.026], [0.3, 0.017], [1, 0.011]]);
    const back = keys([[0, 0.052], [0.3, 0.034], [1, 0.019]]);
    const half = keys([[0, 0.022], [0.3, 0.014], [1, 0.0095]]);
    blade(b, path, { front: STEER_FWD, region: REGION.frame, section: (t, th) => airfoil(th, front(t), back(t), half(t)), radial: 16 });
  }

  // Bidon et porte-bidon sur le tube diagonal.
  const dt = dtB.clone().sub(dtA).normalize();
  const dtUp = forwardPerp(dt).negate();
  const bottleA = dtA.clone().lerp(dtB, 0.32).addScaledVector(dtUp, 0.07);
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

  // Poste de pilotage d'une pièce : la potence prolonge le tube de direction et s'élargit dans le dessus du cintre.
  tube(b, [HEAD_TOP.clone().addScaledVector(STEER_UP, 0.01), STEM_BASE.clone().addScaledVector(STEER_UP, 0.012)], {
    front: STEER_FWD,
    region: REGION.carbon,
    section: (_t, th) => airfoil(th, 0.029, 0.048, 0.026),
    ds: 0.01,
    radial: 18,
  });
  tube(b, [STEM_BASE.clone().add(V(0, 0, -0.022)), BAR_CENTER.clone().add(V(0, 0, 0.012))], {
    front: Y,
    region: REGION.carbon,
    section: (t, th) => {
      const half = lerp(0.024, 0.04, t * t);
      return oval(th, lerp(0.022, 0.012, t), lerp(0.02, 0.012, t), half, half, 3.2);
    },
    ds: 0.015,
    radial: 18,
  });
  bar(b);
  for (const side of [1, -1] as const) hood(b, side);
  saddle(b);
  derailleurs(b);
  chain(b);
  calipers(b);
  hoses(b, fork);
  return b;
}

/** Étrier à plat sur son disque : un corps arqué qui enserre le bord, et sa patte vers le cadre. */
function calipers(b: MeshBuilder) {
  const caliper = (axle: Vector3, x: number, toward: Vector3, mount: Vector3) => {
    const a0 = Math.atan2(toward.z, toward.y);
    const at = (a: number, r: number) => axle.clone().add(V(x, r * Math.cos(a), r * Math.sin(a)));
    const path = curve((t) => at(a0 + (t - 0.5) * 0.7, 0.074), 12);
    b.sweep({
      path,
      ds: 0.008,
      radial: 12,
      front: toward.clone().normalize(),
      section: (s, th) => oval(th, 0.013, 0.011, 0.012, 0.012, 3.5).map((v) => v * roundEnds(s, 0, path.length, 0.012)) as SectionPoint,
      region: REGION.carbon,
      capStart: 'pole',
      capEnd: 'pole',
    });
    tube(b, [at(a0, 0.074), mount], { front: X, region: REGION.carbon, section: (_t, th) => oval(th, 0.008, 0.008, 0.008, 0.008), ds: 0.02, radial: 8 });
  };
  // Devant : derrière le fourreau gauche. Derrière : sur la base gauche.
  const behindFork = STEER_UP.clone().multiplyScalar(0.85).addScaledVector(STEER_FWD, -0.52);
  caliper(FRONT_AXLE, FRONT_ROTOR_X, behindFork, V(0.056, FRONT_AXLE.y + 0.068, FRONT_AXLE.z - 0.022));
  caliper(REAR_AXLE, REAR_ROTOR_X, V(0, 0.36, 0.93), V(0.064, REAR_AXLE.y - 0.006, REAR_AXLE.z + 0.068));
}

/** Gaines de frein et de dérailleur : ce qu'un cintre intégré laisse encore voir. */
function hoses(b: MeshBuilder, fork: (d: number, f: number, x: number) => Vector3) {
  const hose = (points: Vector3[]) =>
    b.sweep({
      path: spline(points),
      ds: 0.02,
      radial: 6,
      front: X,
      section: (_s, th) => oval(th, 0.0028, 0.0028, 0.0028, 0.0028),
      region: REGION.rubber,
      capStart: 'open',
      capEnd: 'open',
    });
  // Du dessus de cintre au haut du tube de direction.
  for (const side of [1, -1]) {
    hose([
      V(side * 0.062, BAR_CENTER.y - 0.006, BAR_CENTER.z + 0.008),
      V(side * 0.036, BAR_CENTER.y - 0.034, BAR_CENTER.z - 0.012),
      V(side * 0.012, HEAD_TOP.y - 0.022, HEAD_TOP.z + 0.03),
    ]);
  }
  // Frein avant : le long de l'arrière du fourreau gauche.
  hose([
    fork(0.02, -0.04, 0.035),
    fork(0.12, -0.032, 0.046),
    fork(0.22, -0.014, 0.047),
    FRONT_AXLE.clone().add(V(FRONT_ROTOR_X + 0.006, 0.083, -0.04)),
  ]);
  // Frein arrière : sur la base gauche.
  hose([V(0.026, 0.31, -0.035), V(0.048, 0.322, -0.17), V(0.056, 0.352, -0.28), REAR_AXLE.clone().add(V(REAR_ROTOR_X, 0.04, 0.062))]);
  // Dérailleur arrière : la boucle qui sort de la base droite.
  hose([V(-0.058, 0.318, -0.27), V(-0.07, 0.31, -0.37), V(-0.08, 0.298, -0.432), V(-0.072, 0.275, -0.435)]);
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

function saddle(b: MeshBuilder) {
  const top = SADDLE_CLAMP.y + 0.035;
  const path = polyline([V(0, top - 0.004, -0.06), V(0, top - 0.012, -0.335)]);
  const L = path.length;
  const width = keys([[0, 0.014], [0.25, 0.024], [0.55, 0.058], [0.78, 0.068], [1, 0.056]]);
  b.sweep({
    path,
    ds: 0.008,
    radial: 20,
    front: Y,
    section: (s, th) => {
      const t = s / L;
      const k = roundEnds(s, 0, L, 0.012, 0.02);
      const w = width(t);
      // Le dessus reste mince : plus épais, il traverserait le cuissard du coureur assis.
      return oval(th, 0.011 * k, 0.017 * k, w * k, w * k, 3.2);
    },
    region: REGION.saddle,
    capStart: 'pole',
    capEnd: 'pole',
  });
  // Rails et chariot de serrage.
  for (const side of [1, -1]) {
    tube(b, [V(side * 0.004, top - 0.012, -0.085), V(side * 0.022, top - 0.03, -0.17), V(side * 0.03, top - 0.028, -0.29)], {
      front: Y,
      region: REGION.alloy,
      section: (_t, th) => oval(th, 0.0045, 0.0045, 0.0045, 0.0045),
      ds: 0.03,
      radial: 6,
      caps: 'open',
    });
  }
  tube(b, [SADDLE_CLAMP.clone().add(V(0.034, 0.002, 0)), SADDLE_CLAMP.clone().add(V(-0.034, 0.002, 0))], {
    front: Y,
    region: REGION.carbon,
    section: (t, th) => oval(th, 0.012, 0.012, 0.016, 0.016, 3).map((v) => v * roundEnds(t, 0, 1, 0.12)) as SectionPoint,
    ds: 0.01,
    radial: 14,
    caps: 'pole',
  });
}

function derailleurs(b: MeshBuilder) {
  // Dérailleur avant, côté droit, sur le tube de selle.
  const fd = BB.clone().addScaledVector(SEAT_DIR, 0.155);
  tube(b, [fd.clone().add(V(-0.012, 0, 0.02)), fd.clone().add(V(-0.078, -0.012, 0.035))], {
    front: Z,
    region: REGION.carbon,
    section: (t, th) => oval(th, 0.03, 0.03, 0.009, 0.009, 4).map((v) => v * roundEnds(t, 0, 1, 0.12)) as SectionPoint,
    ds: 0.012,
    radial: 14,
    caps: 'pole',
  });
  // Dérailleur arrière : corps, chape et galets, sous le pignon engagé.
  const x = CHAIN_REAR_X;
  const hanger = V(-0.066, REAR_AXLE.y - 0.025, REAR_AXLE.z - 0.005);
  tube(b, [hanger, V(x - 0.022, REAR_AXLE.y - 0.062, REAR_AXLE.z - 0.035), V(x - 0.012, REAR_AXLE.y - 0.08, REAR_AXLE.z - 0.012)], {
    front: X,
    region: REGION.carbon,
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
    region: REGION.carbon,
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

/** Chaîne : boucle plateau, pignon, galets ; fins maillons en alternance de couleur, au pas d'un demi-pouce. */
function chain(b: MeshBuilder) {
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

export function wheel(rear: boolean): MeshBuilder {
  const b = new MeshBuilder();
  const O = V(0, 0, 0);
  // Pneu de 28 mm.
  const tireC = TIRE_R - TIRE_HALF;
  b.sweep({
    path: circle(O, X, Y, tireC),
    ds: (2 * Math.PI * tireC) / 72,
    radial: 12,
    front: Y,
    section: (_s, th) => oval(th, TIRE_HALF, TIRE_HALF, TIRE_HALF, TIRE_HALF, 2.1),
    region: REGION.rubber,
  });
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
  // Moyeu : deux flasques, rapprochées du côté droit à l'arrière pour laisser place à la cassette.
  const half = rear ? 0.07 : 0.056;
  const flangeL = rear ? 0.048 : 0.032;
  const flangeR = rear ? 0.019 : 0.032;
  const hub = keys([[-half, 0.008], [-flangeR - 0.008, 0.012], [-flangeR, 0.027], [-flangeR + 0.008, 0.016], [flangeL - 0.008, 0.016], [flangeL, 0.027], [flangeL + 0.008, 0.012], [half, 0.008]]);
  tube(b, [V(-half, 0, 0), V(half, 0, 0)], {
    front: Y,
    region: REGION.carbon,
    section: (t, th) => {
      const r = hub((2 * t - 1) * half);
      return oval(th, r, r, r, r);
    },
    ds: 0.006,
    radial: 14,
  });
  // Rayons plats et fins, alternés d'une flasque à l'autre : 20 devant, 24 derrière.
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
  // Disque de frein de 160 mm côté gauche, et son araignée.
  const rotorX = rear ? REAR_ROTOR_X : FRONT_ROTOR_X;
  const rotorC = 0.072;
  const RL = 2 * Math.PI * rotorC;
  const holes: number[] = [];
  for (let k = 0; k < 12; k++) holes.push(((k + 0.25) / 12) * RL, ((k + 0.62) / 12) * RL);
  b.sweep({
    path: circle(V(rotorX, 0, 0), X, Y, rotorC),
    ds: RL / 48,
    sCuts: holes,
    radial: 8,
    thetaCuts: [Math.PI / 2 - 0.5, Math.PI / 2 + 0.5, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5],
    front: Y,
    section: (_s, th) => oval(th, 0.008, 0.008, 0.001, 0.001, 8),
    region: (s, th) => {
      const k = ((s / RL) * 12) % 1;
      return k > 0.25 && k < 0.62 && Math.abs(Math.cos(th)) < Math.cos(0.5 + 0.0001) ? REGION.carbon : REGION.steel;
    },
  });
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    const d = V(0, Math.cos(a), Math.sin(a));
    tube(b, [d.clone().multiplyScalar(0.016).add(V(rotorX - 0.002, 0, 0)), d.clone().multiplyScalar(0.066).add(V(rotorX, 0, 0))], {
      front: X,
      region: REGION.alloy,
      section: (t, th) => oval(th, 0.0016, 0.0016, lerp(0.006, 0.004, t), lerp(0.006, 0.004, t), 3),
      ds: 1,
      radial: 8,
      caps: 'open',
    });
  }
  if (rear) cassette(b);
  return b;
}

/** Cassette de douze pignons, côté droit, solidaire de la roue arrière. */
export function cassette(b: MeshBuilder) {
  const radii = SPROCKET_TEETH.map(sprocketRadius);
  const len = radii.length * SPROCKET_STEP;
  const cuts: number[] = [];
  radii.forEach((_, k) => {
    const s = k * SPROCKET_STEP;
    cuts.push(s, s + 0.0002, s + SPROCKET_THICK, s + SPROCKET_THICK + 0.0002);
  });
  tube(b, [V(CASSETTE_X, 0, 0), V(CASSETTE_X - len, 0, 0)], {
    front: Y,
    region: REGION.steel,
    sCuts: cuts.map((c) => c / len),
    section: (t, th) => {
      const s = t * len;
      const k = Math.min(radii.length - 1, Math.floor(s / SPROCKET_STEP + 1e-6));
      const inCog = s - k * SPROCKET_STEP >= 0.0001 && s - k * SPROCKET_STEP <= SPROCKET_THICK + 0.0001;
      const r = inCog ? radii[k]! : radii[k]! - 0.006;
      return oval(th, r, r, r, r);
    },
    ds: 0.01,
    radial: 22,
  });
}

/* ---------- Pédalier (repère local : axe du pédalier, manivelle gauche vers le haut) ---------- */

export function crankset(): MeshBuilder {
  const b = new MeshBuilder();
  // Deux plateaux à grosses dents (une sur deux d'un vrai plateau) : faces noires, denture claire.
  for (const [x, rMid, w, teeth] of [[-0.072, 0.094, 0.024, 26], [-0.063, 0.064, 0.018, 18]] as const) {
    const L = 2 * Math.PI * rMid;
    b.sweep({
      path: circle(V(x, 0, 0), X, Y, rMid),
      ds: L / (teeth * 3),
      radial: 8,
      front: Y,
      thetaCuts: [0.55, -0.55],
      section: (s, th) => {
        const t = ((s / L) * teeth) % 1;
        const tooth = Math.max(0, 1 - Math.abs(t - 0.5) * 2.6);
        const [a, bb] = oval(th, w / 2, w / 2, 0.003, 0.003, 8);
        return [a + (Math.cos(th) > 0.5 ? 0.006 * tooth : 0), bb];
      },
      region: (_s, th) => (Math.abs(th) < 0.55 ? REGION.alloy : REGION.carbon),
    });
  }
  // Araignée à quatre branches.
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k / 4) * Math.PI * 2;
    const d = V(0, Math.cos(a), Math.sin(a));
    tube(b, [d.clone().multiplyScalar(0.012).add(V(-0.07, 0, 0)), d.clone().multiplyScalar(0.088).add(V(-0.068, 0, 0))], {
      front: X,
      region: REGION.carbon,
      section: (t, th) => oval(th, 0.0055, 0.0055, lerp(0.016, 0.01, t), lerp(0.016, 0.01, t), 3),
      ds: 0.03,
      radial: 10,
      caps: 'pole',
    });
  }
  // Axe et manivelles profilées, gauche vers le haut, droite vers le bas.
  tube(b, [V(0.082, 0, 0), V(-0.082, 0, 0)], { front: Y, region: REGION.alloy, section: (_t, th) => oval(th, 0.011, 0.011, 0.011, 0.011), ds: 0.05, radial: 14 });
  for (const side of [1, -1]) {
    const a = V(side * 0.084, 0, 0);
    const z = V(side * 0.09, side * CRANK, 0);
    const arm = polyline([a.clone().add(V(0, -side * 0.012, 0)), z.clone().add(V(0, side * 0.012, 0))]);
    const L = arm.length;
    b.sweep({
      path: arm,
      ds: 0.015,
      radial: 14,
      front: Z,
      section: (s, th) => {
        const t = s / L;
        const k = roundEnds(s, 0, L, 0.014, 0.012);
        return oval(th, lerp(0.025, 0.017, t) * k, lerp(0.025, 0.017, t) * k, lerp(0.013, 0.0105, t) * k, lerp(0.013, 0.0105, t) * k, 2.4);
      },
      region: REGION.carbon,
      capStart: 'pole',
      capEnd: 'pole',
    });
  }
  return b;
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
export function bakeBikeAo({ frame, front, rear, cranks }: { frame: MeshBuilder; front: MeshBuilder; rear: MeshBuilder; cranks: MeshBuilder }) {
  bakeAo({ mesh: frame }, [{ mesh: frame }, { mesh: front, offset: FRONT_AXLE }, { mesh: rear, offset: REAR_AXLE }]);
  for (const mesh of [front, rear, cranks]) bakeAo({ mesh }, [{ mesh }]);
  for (const mesh of [frame, front, rear]) {
    mesh.ao = mesh.ao.map((v, i) => (mesh.regions[i] === REGION.chain || mesh.regions[i] === REGION.steel ? Math.max(v, 0.85) : v));
  }
}

export async function buildBike(out: string) {
  const w = new GlbWriter();
  const doc = w.doc;
  const scene = doc.createScene('bike');
  const root = doc.createNode('bike');
  scene.addChild(root);
  const parts: Record<string, number> = {};
  const add = (name: string, mesh: MeshBuilder, translation: Vector3, parent = root) => {
    parts[name] = mesh.triangleCount;
    const node = doc.createNode(name).setMesh(w.mesh(name, mesh)).setTranslation([translation.x, translation.y, translation.z]);
    parent.addChild(node);
    return node;
  };
  const frameMesh = frame();
  const front = wheel(false);
  const rear = wheel(true);
  const cranks = crankset();
  bakeBikeAo({ frame: frameMesh, front, rear, cranks });
  add('frame', frameMesh, V(0, 0, 0));
  add(BIKE_NODE.frontWheel, front, FRONT_AXLE);
  add(BIKE_NODE.rearWheel, rear, REAR_AXLE);
  const cs = add(BIKE_NODE.crankset, cranks, BB);
  // Chaque pédale : un pivot vide sur l'axe, la pièce dans un enfant. La compression des sommets déplace et met à l'échelle
  // le nœud qui porte un maillage ; sur le pivot lui-même, la pédale tournerait autour d'un autre point que son axe.
  for (const [name, side] of [[BIKE_NODE.pedalL, 1], [BIKE_NODE.pedalR, -1]] as const) {
    const pivot = doc.createNode(name).setTranslation([side * PEDAL_X, side * CRANK, 0]);
    cs.addChild(pivot);
    add(`${name}_body`, pedal(side), V(0, 0, 0), pivot);
  }
  for (const [name, p] of [[BIKE_NODE.saddle, BIKE_FIT.saddle], [BIKE_NODE.hoodL, BIKE_FIT.hoodL], [BIKE_NODE.hoodR, BIKE_FIT.hoodR]] as const) {
    root.addChild(doc.createNode(name).setTranslation([p.x, p.y, p.z]));
  }
  const glb = await w.write(out);
  return { parts, bytes: glb.byteLength };
}
