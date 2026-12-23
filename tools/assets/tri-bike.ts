/**
 * Vélo de triathlon, aux cotes d'un contre-la-montre : cadre profilé à tube horizontal plat, tube de selle
 * redressé qui épouse la roue, haubans abaissés, coffre dans le triangle et sacoche sur le tube horizontal, roue arrière
 * pleine et roue avant à trois bâtons, cintre de base plat et prolongateurs à coussinets, bidon entre les bras et un
 * autre derrière la selle, selle courte à bec fendu, mono-plateau. Mêmes axes, boîtier et pièces mobiles que le vélo de
 * route (`bike.ts`) ; le cycliste, lui, roule couché sur les prolongateurs.
 */
import { Vector3 } from 'three';
import { BIKE_NODE, REGION } from '../../src/render/core/asset-contract.ts';
import type { BikeFit } from '../../src/render/riders/rider-pose.ts';
import { airfoil, calipers, cassette, chain, CRANK, crankArms, flanges, hubShell, lerp, PEDAL_X, plate, rearDerailleur, rotor, round, toothed, tube, tyreRing, writeBike } from './bike.ts';
import { BB, forwardPerp, FRONT_AXLE, REAR_AXLE, TIRE_HALF, TIRE_R } from './bike-geometry.ts';
import { curve, keys, MeshBuilder, oval, polyline, roundEnds, smooth, type SectionPoint } from './mesh.ts';
import { Body, polygonize, simplify, smax, smin, splitRegions, type Shape } from './sdf.ts';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const X = V(1, 0, 0);
const Y = V(0, 1, 0);
const Z = V(0, 0, 1);
const SKIN = { joints: [0], weights: [1] };

/* ---------- Géométrie (m) ---------- */

/** Tube de selle redressé : la selle avance, le cycliste peut se coucher sans que les cuisses butent sur le buste. */
const SEAT_DIR = V(0, Math.sin((78 * Math.PI) / 180), -Math.cos((78 * Math.PI) / 180));
const SEAT_TOP = BB.clone().addScaledVector(SEAT_DIR, 0.545);
/** Sommet de la selle au point d'assise : même longueur de jambe que sur le vélo de route (0,746 m du boîtier). */
const SADDLE_Y = 1.0;
const SADDLE_Z = -0.155;
const CLAMP = BB.clone().addScaledVector(SEAT_DIR, 0.69);

const PAD_X = 0.108;
const GRIP_X = 0.031;
/** Dessus du coussinet sous le coude, et milieu de la poignée du prolongateur. */
const PAD = V(PAD_X, 0.915, 0.4);
const GRIP = V(GRIP_X, 1.022, 0.763);
/** La poignée monte vers l'avant, comme un bâton de ski : sa direction et sa longueur de part et d'autre du milieu. */
const GRIP_DIR = V(0, Math.sin((55 * Math.PI) / 180), Math.cos((55 * Math.PI) / 180));
const GRIP_BELOW = 0.058;
const GRIP_ABOVE = 0.048;
/** Bouts du cintre de base : les cocottes, pour démarrer et relancer en danseuse. */
const HOOD_X = 0.205;

export const TRI_FIT: BikeFit = {
  saddle: { x: 0, y: SADDLE_Y, z: SADDLE_Z },
  hoodL: { x: HOOD_X, y: 0.855, z: 0.572 },
  hoodR: { x: -HOOD_X, y: 0.855, z: 0.572 },
  bb: { x: BB.x, y: BB.y, z: BB.z },
  crankLength: CRANK,
  pedalHalfWidth: PEDAL_X,
  aero: {
    padL: { x: PAD.x, y: PAD.y, z: PAD.z },
    padR: { x: -PAD.x, y: PAD.y, z: PAD.z },
    gripL: { x: GRIP.x, y: GRIP.y, z: GRIP.z },
    gripR: { x: -GRIP.x, y: GRIP.y, z: GRIP.z },
  },
};

/* ---------- Surfaces moulées ---------- */

/** Un point du profil de côté : `[z, y]`, vers l'avant puis vers le haut. */
type P = readonly [number, number];
type Field = (z: number, y: number) => number;

/** Distance signée au polygone `outline`, négative dedans. */
function polygon(outline: readonly P[]): Field {
  return (z, y) => {
    let d = Infinity;
    let inside = false;
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
      const [az, ay] = outline[j]!;
      const [bz, by] = outline[i]!;
      const ez = bz - az;
      const ey = by - ay;
      const t = Math.min(1, Math.max(0, ((z - az) * ez + (y - ay) * ey) / (ez * ez + ey * ey)));
      d = Math.min(d, Math.hypot(z - az - ez * t, y - ay - ey * t));
      if (ay > y !== by > y && z < az + ((y - ay) / ey) * ez) inside = !inside;
    }
    return inside ? -d : d;
  };
}

interface Plank {
  /** Le profil de côté : une distance signée dans le plan du vélo. */
  side: Field;
  /** Demi-épaisseur en travers, selon l'endroit du profil. */
  half: Field;
  /** Rayon des arêtes. */
  edge: number;
  /** Écart à l'axe du vélo : une pièce en double, une de chaque côté (lames de fourche, haubans). */
  apart?: Field;
  region?: (p: Vector3) => number;
}

/**
 * Une pièce de carbone comme les moules d'un cadre de contre-la-montre : un profil de côté aux lignes droites, des flancs
 * plats et des arêtes adoucies. (Des tubes ronds fondus les uns dans les autres donnaient des bosses et des bords mous.)
 */
function plank(o: Plank): Shape {
  return {
    sdf(x, y, z) {
      const a = o.side(z, y) + o.edge;
      const across = o.apart ? Math.abs(Math.abs(x) - o.apart(z, y)) : Math.abs(x);
      const b = across - o.half(z, y) + o.edge;
      return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - o.edge;
    },
    regionAt: o.region ?? (() => REGION.frame),
    skinAt: () => SKIN,
  };
}

const NORMAL_STEP = 0.0015;

async function mould(b: MeshBuilder, body: Body, min: Vector3, max: Vector3, triangles: number, cell = 0.0028) {
  const dense = polygonize(body, min, max, cell);
  const split = splitRegions(body, dense.positions, dense.indices);
  const g = new Vector3();
  const normals = new Float32Array(split.points.length * 3);
  split.points.forEach(({ p }, i) => normals.set(body.gradient(p, g, NORMAL_STEP).toArray(), i * 3));
  const simple = await simplify(split.points, split.indices, triangles, 0.003, undefined, { values: normals, weight: 0.5 });
  b.addMesh(
    simple.points.map(({ p, r }) => ({ p, n: body.gradient(p, new Vector3(), NORMAL_STEP), region: r, skin: SKIN })),
    simple.indices,
  );
}

const around = (axle: Vector3, y: number, z: number) => Math.hypot(y - axle.y, z - axle.z);
const tyre = (axle: Vector3, x: number, y: number, z: number) => Math.hypot(around(axle, y, z) - (TIRE_R - TIRE_HALF), x) - TIRE_HALF;

/** Jeu autour des pneus : le tube de selle et le tube diagonal les épousent en arc, sans les toucher. */
const WHEEL_CUTOUT = TIRE_R + 0.016;

/* ---------- Cadre et fourche ---------- */

/** Le triangle avant : tube horizontal plat, douille carénée, tube diagonal très haut, tube de selle redressé. */
const OUTLINE: readonly P[] = [
  [0.422, 0.838],
  [0.3, 0.82],
  [-0.158, 0.806],
  [-0.124, 0.6],
  [-0.1, 0.49],
  [-0.05, 0.25],
  [-0.022, 0.222],
  [0.025, 0.22],
  // Le dessous du tube diagonal, droit du boîtier à la douille, à 2 cm du pneu avant : la roue ne le découpe pas.
  [0.062, 0.262],
  [0.394, 0.678],
  [0.45, 0.668],
  [0.488, 0.66],
  [0.482, 0.69],
];
/** Le jour du triangle. Son bord avant bas est le dessus du tube diagonal, parallèle au dessous : 7,5 cm de profil. */
const WINDOW: readonly P[] = [
  [-0.072, 0.752],
  [0.3, 0.768],
  [0.299, 0.682],
  [0.044, 0.362],
  [0.025, 0.34],
  [-0.056, 0.7],
];

/** La ligne du dessous du tube diagonal : `u` le long d'elle depuis le boîtier, `v` vers le haut du tube. */
const DT_FROM: P = [0.062, 0.262];
const DT_DIR: P = [0.624, 0.782];
const alongDown = (z: number, y: number) => {
  const [dz, dy] = [z - DT_FROM[0], y - DT_FROM[1]];
  return { u: dz * DT_DIR[0] + dy * DT_DIR[1], v: dy * DT_DIR[0] - dz * DT_DIR[1] };
};

/** Deux tons : le noir du tube horizontal descend en biseau sur la douille. Le reste au ton du cadre, une bande claire. */
function paintFrame(p: Vector3): number {
  const { x, y, z } = p;
  if (y > 0.748 - Math.max(0, z - 0.29) * 0.62) return REGION.frameAlt;
  const { u, v } = alongDown(z, y);
  const slant = u - v * 0.75;
  if (Math.abs(x) > 0.012 && v > 0.02 && v < 0.056 && slant > 0.1 && slant < 0.34) return REGION.decal;
  return REGION.frame;
}

/** L'épaisseur du triangle : mince en aile, large à la douille et surtout au boîtier. */
const mainHalf: Field = (z, y) => {
  const head = 0.005 * smooth(0.24, 0.4, z) * smooth(0.55, 0.74, y);
  const bb = 1 - smooth(0.05, 0.17, Math.hypot(z, y - BB.y));
  return lerp(0.0195 + head, 0.042, bb);
};

async function monocoque(b: MeshBuilder) {
  const outer = polygon(OUTLINE);
  const window_ = polygon(WINDOW);
  const main = plank({
    side: (z, y) => {
      const frame = smax(outer(z, y), -window_(z, y), 0.014);
      const wheels = Math.max(WHEEL_CUTOUT - around(REAR_AXLE, y, z), WHEEL_CUTOUT - around(FRONT_AXLE, y, z));
      return smax(frame, wheels, 0.006);
    },
    half: mainHalf,
    edge: 0.012,
    region: paintFrame,
  });
  // Bases épaisses au boîtier, haubans abaissés ; pattes au droit de l'axe arrière.
  const chainstays = plank({
    side: polygon([[0.02, 0.305], [-0.4, 0.357], [-0.418, 0.338], [-0.41, 0.322], [0, 0.232]]),
    half: (z) => lerp(0.014, 0.0085, smooth(0.05, 0.36, -z)),
    apart: (z) => lerp(0.031, 0.066, smooth(0.02, 0.3, -z)),
    edge: 0.008,
  });
  const seatstays = plank({
    side: polygon([[-0.096, 0.592], [-0.41, 0.364], [-0.415, 0.34], [-0.394, 0.33], [-0.082, 0.536]]),
    half: () => 0.0088,
    // Écartés dès le tube de selle : entre les deux, le pneu (sinon sa découpe les dentelle).
    apart: (z) => lerp(0.008, 0.031, smooth(0.075, 0.11, -z)) + lerp(0, 0.035, Math.min(1, Math.max(0, (-z - 0.11) / 0.28))),
    edge: 0.007,
  });
  const dropouts = plank({
    side: polygon([[-0.424, 0.362], [-0.394, 0.362], [-0.386, 0.33], [-0.402, 0.318], [-0.424, 0.33]]),
    half: () => 0.0065,
    apart: () => 0.068,
    edge: 0.004,
    region: () => REGION.carbon,
  });
  // La fourche : deux lames droites et profondes, réunies sous la douille par une tête dans son prolongement.
  const blades = plank({
    side: polygon([[0.484, 0.668], [0.608, 0.338], [0.588, 0.32], [0.566, 0.326], [0.414, 0.662]]),
    half: (_z, y) => lerp(0.0085, 0.012, smooth(0.36, 0.6, y)),
    apart: (_z, y) => lerp(0.056, 0.02, smooth(0.6, 0.682, y)),
    edge: 0.0075,
  });
  const crownSide = polygon([[0.488, 0.668], [0.476, 0.704], [0.396, 0.694], [0.41, 0.648]]);
  const crown = plank({
    side: (z, y) => smax(crownSide(z, y), WHEEL_CUTOUT - 0.004 - around(FRONT_AXLE, y, z), 0.005),
    half: () => 0.029,
    edge: 0.012,
    region: paintFrame,
  });
  const body = new Body([main, chainstays, seatstays, dropouts, blades, crown], (d, x, y, z) => {
    let frame = smin(smin(d[0]!, d[1]!, 0.012), d[2]!, 0.008);
    frame = Math.min(frame, d[3]!, smin(d[4]!, d[5]!, 0.006));
    return smax(frame, 0.008 - Math.min(tyre(REAR_AXLE, x, y, z), tyre(FRONT_AXLE, x, y, z)), 0.003);
  });
  await mould(b, body, V(-0.082, 0.208, -0.432), V(0.082, 0.846, 0.616), 7200);
}

/**
 * Le coffre à boisson entre le tube diagonal et le tube de selle, la sacoche sur le tube horizontal et la potence, à
 * fleur derrière elle : trois pièces d'un noir mat.
 */
async function boxes(b: MeshBuilder) {
  const box = async (outline: readonly P[], half: number, edge: number, min: Vector3, max: Vector3, triangles: number) => {
    const shape = plank({ side: polygon(outline), half: () => half, edge, region: () => REGION.carbon });
    await mould(b, new Body([shape], (d) => d[0]!), min, max, triangles);
  };
  // Le coffre remplit l'angle du tube de selle et du tube diagonal, posé sur les deux.
  await box([[0.044, 0.342], [0.018, 0.348], [-0.03, 0.536], [-0.01, 0.562], [0.166, 0.568], [0.204, 0.558], [0.2, 0.544], [0.09, 0.404]], 0.026, 0.008, V(-0.033, 0.33, -0.044), V(0.033, 0.584, 0.22), 420);
  await box([[0.19, 0.812], [0.216, 0.853], [0.33, 0.862], [0.372, 0.842], [0.372, 0.82]], 0.0205, 0.008, V(-0.028, 0.802, 0.18), V(0.028, 0.872, 0.382), 200);
  await box([[0.366, 0.828], [0.488, 0.842], [0.502, 0.854], [0.49, 0.866], [0.376, 0.862]], 0.022, 0.009, V(-0.03, 0.82, 0.358), V(0.03, 0.874, 0.51), 260);
  // Le bec du coffre, à l'avant, là où le cycliste le remplit.
  tube(b, [V(0, 0.558, 0.178), V(0, 0.58, 0.194)], { front: Z, region: REGION.carbon, section: (t, th) => oval(th, 0.011, 0.011, 0.013, 0.013, 2.4).map((v) => v * roundEnds(t, 0, 1, 0, 0.4)) as SectionPoint, ds: 0.006, radial: 12, caps: 'pole' });
}

/* ---------- Poste de pilotage ---------- */

/** Le cintre de base : une aile plate d'un bout à l'autre, qui file droit puis se retourne vers l'avant. */
function baseBar(b: MeshBuilder) {
  const half = [V(HOOD_X, 0.843, 0.56), V(HOOD_X, 0.836, 0.515), V(0.172, 0.835, 0.474), V(0.07, 0.851, 0.474)];
  const points = [...half, ...half.map((p) => V(-p.x, p.y, p.z)).reverse()];
  const path = polyline(points, 0.035);
  b.sweep({
    path,
    ds: 0.02,
    radial: 12,
    front: Y,
    section: (s, th) => {
      // Ronde sous les poignées, en aile au milieu.
      const flat = smooth(0.07, 0.12, Math.min(s, path.length - s));
      const thick = lerp(0.0125, 0.0075, flat);
      const chord = lerp(0.0125, 0.024, flat);
      return oval(th, thick, thick, chord, chord, lerp(2, 2.6, flat));
    },
    region: REGION.carbon,
    capStart: 'flat',
    capEnd: 'flat',
  });
}

/** Poignées du cintre de base et leurs leviers de frein, pendants vers l'avant. */
function bullhorns(b: MeshBuilder) {
  for (const side of [1, -1]) {
    const x = side * HOOD_X;
    tube(b, [V(x, 0.842, 0.535), V(x, 0.848, 0.612)], {
      front: Y,
      region: REGION.tape,
      section: (_t, th) => oval(th, 0.0148, 0.0148, 0.0148, 0.0148),
      ds: 0.02,
      radial: 14,
      caps: 'flat',
    });
    tube(b, [V(x, 0.848, 0.612), V(x, 0.847, 0.642)], { front: Y, region: REGION.carbon, section: (t, th) => oval(th, 0.016, 0.017, 0.0125, 0.0125, 3).map((v) => v * roundEnds(t, 0, 1, 0, 0.5)) as SectionPoint, ds: 0.005, radial: 14, caps: 'pole' });
    const path = polyline([V(x, 0.84, 0.626), V(x, 0.808, 0.632), V(x, 0.786, 0.612), V(x, 0.782, 0.572)], 0.012);
    b.sweep({
      path,
      ds: 0.006,
      radial: 10,
      front: Z,
      section: (s, th) => {
        const k = roundEnds(s, 0, path.length, 0, 0.01);
        return oval(th, 0.004 * k, 0.004 * k, 0.0062 * k, 0.0062 * k, 3);
      },
      region: REGION.alloy,
      capStart: 'flat',
      capEnd: 'pole',
    });
  }
}

/** Les prolongateurs : sous le coussinet, la montée, puis la poignée relevée ; leurs colonnes, manettes et mousses. */
function extensions(b: MeshBuilder) {
  for (const side of [1, -1]) {
    const middle = V(side * GRIP_X, GRIP.y, GRIP.z);
    const low = middle.clone().addScaledVector(GRIP_DIR, -GRIP_BELOW);
    const tip = middle.clone().addScaledVector(GRIP_DIR, GRIP_ABOVE);
    const path = polyline([V(side * 0.094, 0.892, 0.365), V(side * 0.088, 0.894, 0.52), V(side * 0.052, 0.925, 0.645), low, tip], 0.04);
    const grip = path.length - GRIP_BELOW - GRIP_ABOVE;
    b.sweep({
      path,
      ds: 0.022,
      sCuts: [grip, grip + 0.004],
      radial: 10,
      front: Y,
      section: (s, th) => {
        const r = lerp(0.0112, 0.0152, smooth(grip, grip + 0.004, s));
        return oval(th, r, r, r, r);
      },
      region: (s) => (s > grip ? REGION.tape : REGION.carbon),
      capStart: 'flat',
      capEnd: 'flat',
    });
    // Manette au bout.
    tube(b, [tip.clone().addScaledVector(GRIP_DIR, -0.002), tip.clone().addScaledVector(GRIP_DIR, 0.02)], {
      front: forwardPerp(GRIP_DIR),
      region: REGION.carbon,
      section: (t, th) => oval(th, 0.0135, 0.0135, 0.0125, 0.0125, 2.8).map((v) => v * roundEnds(t, 0, 1, 0, 0.5)) as SectionPoint,
      ds: 0.004,
      radial: 12,
      caps: 'pole',
    });
    // La colonne du coussinet : un fût profilé sur le cintre, ses deux entretoises claires, et la bride du tube.
    const foot = V(side * 0.084, 0.848, 0.474);
    const head = V(side * 0.092, 0.892, 0.445);
    tube(b, [foot, head], { front: Z, region: (t) => ((t > 0.36 && t < 0.42) || (t > 0.64 && t < 0.7) ? REGION.alloy : REGION.carbon), sCuts: [0.36, 0.42, 0.64, 0.7], section: (_t, th) => oval(th, 0.014, 0.018, 0.0085, 0.0085, 3), ds: 0.012, radial: 14 });
    tube(b, [V(side * 0.093, 0.892, 0.418), V(side * 0.092, 0.893, 0.475)], { front: Y, region: REGION.carbon, section: (t, th) => oval(th, 0.015, 0.014, 0.016, 0.016, 4).map((v) => v * roundEnds(t, 0, 1, 0.12)) as SectionPoint, ds: 0.008, radial: 14, caps: 'pole' });
    pad(b, side);
  }
}

/** Coussinet : une coque de carbone relevée sur le bord extérieur, sa mousse par-dessus. */
function pad(b: MeshBuilder, side: number) {
  const from = V(side * PAD_X, PAD.y - 0.011, PAD.z - 0.042);
  const to = V(side * PAD_X, PAD.y + 0.008, PAD.z + 0.06);
  const shellOf = (drop: number, thick: number, wide: number, lip: number, region: number) => {
    const path = polyline([from.clone().add(V(0, -drop, 0)), to.clone().add(V(0, -drop, 0))]);
    b.sweep({
      path,
      ds: 0.014,
      radial: 12,
      front: Y,
      sCuts: [0.002, 0.006, path.length - 0.006, path.length - 0.002],
      section: (s, th) => {
        const k = roundEnds(s, 0, path.length, 0.02, 0.02);
        const [up, across] = oval(th, thick, thick, wide * k, wide * k, 3);
        // Le bord extérieur remonte et enveloppe l'avant-bras ; `across` : positif côté gauche du sens de marche.
        const out = Math.max(0, (across * side * -1) / wide - 0.25) / 0.75;
        return [up + lip * out * out, across];
      },
      region,
      capStart: 'pole',
      capEnd: 'pole',
    });
  };
  shellOf(0.011, 0.005, 0.044, 0.024, REGION.carbon);
  shellOf(0.0035, 0.0055, 0.038, 0.022, REGION.tape);
}

/** Un bidon le long de `a` → `b` : goulot, corps au ton du cadre, bague claire. */
function bottle(b: MeshBuilder, from: Vector3, to: Vector3, radius: number) {
  const dir = to.clone().sub(from).normalize();
  tube(b, [from, to], {
    front: forwardPerp(dir),
    region: (t) => (t > 0.84 ? REGION.carbon : t > 0.45 && t < 0.62 ? REGION.decal : REGION.frame),
    sCuts: [0.45, 0.62, 0.84],
    section: (t, th) => {
      const r = keys([[0, radius * 0.94], [0.12, radius], [0.78, radius], [0.84, radius * 0.72], [0.9, radius * 0.45], [1, radius * 0.4]])(t);
      return oval(th, r, r, r, r, 2).map((v) => v * roundEnds(t, 0, 1, 0.04, 0.02)) as SectionPoint;
    },
    ds: 0.016,
    radial: 12,
    caps: 'pole',
  });
}

/** Un bidon à sa vraie taille (750 ml) : 74 mm de diamètre, couché sur son porte-bidon. */
const BOTTLE_RADIUS = 0.037;
const BOTTLE_LENGTH = 0.238;

/** Un cerclage qui retient un bidon, à la fraction `t` de sa longueur. */
function strap(b: MeshBuilder, low: Vector3, high: Vector3, t: number, under: Vector3) {
  const along = high.clone().sub(low).normalize();
  const center = low.clone().lerp(high, t);
  b.sweep({
    path: curve((u) => center.clone().addScaledVector(X, Math.cos(u * TAU) * (BOTTLE_RADIUS + 0.002)).addScaledVector(under, Math.sin(u * TAU) * (BOTTLE_RADIUS + 0.002)), 40),
    ds: 0.016,
    radial: 5,
    front: along,
    section: (_s, th) => oval(th, 0.009, 0.009, 0.0028, 0.0028, 3),
    region: REGION.carbon,
  });
}

/** Vers le dessous d'un bidon couché de `low` à `high` : là passe son porte-bidon. */
function underside(low: Vector3, high: Vector3): Vector3 {
  const under = forwardPerp(high.clone().sub(low).normalize()).multiplyScalar(-1);
  return under.y > 0 ? under.multiplyScalar(-1) : under;
}

/** Le bidon entre les prolongateurs (une option), sur sa patte, le goulot vers l'avant. */
export function frontBottle(): MeshBuilder {
  const b = new MeshBuilder();
  const low = V(0, 0.9, 0.42);
  const high = low.clone().add(V(0, 0.064, 0.23).setLength(BOTTLE_LENGTH));
  bottle(b, low, high, BOTTLE_RADIUS);
  const under = underside(low, high);
  tube(b, [V(0, 0.852, 0.476), low.clone().lerp(high, 0.36).addScaledVector(under, BOTTLE_RADIUS)], { front: Z, region: REGION.carbon, section: (_t, th) => oval(th, 0.012, 0.012, 0.016, 0.016, 3), ds: 0.02, radial: 10 });
  for (const t of [0.18, 0.56]) strap(b, low, high, t, under);
  return b;
}

/** Le bidon de selle (une option) : couché derrière la selle, son porte-bidon accroché aux rails. */
export function saddleBottle(): MeshBuilder {
  const b = new MeshBuilder();
  const low = V(0, 0.862, -0.27);
  const high = low.clone().add(V(0, Math.sin((50 * Math.PI) / 180), -Math.cos((50 * Math.PI) / 180)).multiplyScalar(BOTTLE_LENGTH));
  bottle(b, low, high, BOTTLE_RADIUS);
  const under = underside(low, high);
  const at = (t: number, off: number) => low.clone().lerp(high, t).addScaledVector(under, off);
  // La patte sous les rails, puis le berceau qui remonte le long du bidon.
  tube(b, [V(0, SADDLE_Y - 0.04, -0.21), at(0.3, BOTTLE_RADIUS + 0.012)], { front: X, region: REGION.carbon, section: (_t, th) => oval(th, 0.006, 0.006, 0.016, 0.016, 3), ds: 0.02, radial: 10 });
  tube(b, [at(-0.04, -0.012), at(-0.02, BOTTLE_RADIUS + 0.004), at(0.3, BOTTLE_RADIUS + 0.008), at(0.68, BOTTLE_RADIUS + 0.004)], { front: X, region: REGION.carbon, section: (_t, th) => oval(th, 0.004, 0.004, 0.02, 0.02, 3), ds: 0.012, radial: 10 });
  for (const t of [0.14, 0.6]) strap(b, low, high, t, under);
  return b;
}

/* ---------- Selle et tige ---------- */

/** Tige de selle profilée et son chariot. */
function seatpost(b: MeshBuilder) {
  tube(b, [SEAT_TOP.clone().addScaledVector(SEAT_DIR, -0.012), CLAMP.clone().addScaledVector(SEAT_DIR, 0.002)], {
    region: REGION.carbon,
    section: (_t, th) => airfoil(th, 0.022, 0.055, 0.0135),
    ds: 0.03,
    radial: 16,
    caps: 'flat',
  });
  tube(b, [V(0, CLAMP.y + 0.006, -0.112), V(0, CLAMP.y + 0.006, -0.186)], {
    front: Y,
    region: REGION.carbon,
    section: (t, th) => oval(th, 0.009, 0.016, 0.026, 0.026, 4).map((v) => v * roundEnds(t, 0, 1, 0.1)) as SectionPoint,
    ds: 0.009,
    radial: 16,
    caps: 'pole',
  });
}

/**
 * Selle courte de triathlon à bec fendu : deux demi-coques, écartées devant, qui se rejoignent à l'arrière en laissant
 * au milieu leur rigole.
 */
function saddle(b: MeshBuilder) {
  const nose = SADDLE_Z + 0.115;
  const tail = SADDLE_Z - 0.105;
  const length = nose - tail;
  // `t` : 0 au bec, 1 au troussequin.
  const width = keys([[0, 0.0115], [0.35, 0.0125], [0.75, 0.033], [1, 0.0345]]);
  const center = keys([[0, 0.0185], [0.35, 0.0185], [0.75, 0.0325], [1, 0.034]]);
  const depth = keys([[0, 0.03], [0.45, 0.027], [1, 0.017]]);
  const roof = (t: number) => SADDLE_Y - 0.004 * smooth(0, 0.3, 1 - t) + 0.006 * smooth(0.75, 1, t);
  for (const side of [1, -1]) {
    const path = polyline(Array.from({ length: 13 }, (_, i) => V(side * center(i / 12), roof(i / 12) - depth(i / 12) / 2, nose - (length * i) / 12)), 0.01);
    const L = path.length;
    b.sweep({
      path,
      ds: 0.018,
      radial: 14,
      front: Y,
      sCuts: [0.0015, 0.005, 0.01, L - 0.016, L - 0.008, L - 0.002],
      thetaCuts: [Math.acos(-0.35), -Math.acos(-0.35)],
      section: (s, th) => {
        const t = s / L;
        const k = roundEnds(s, 0, L, 0.014, 0.022);
        const h = (depth(t) / 2) * k;
        return oval(th, h, h, width(t) * k, width(t) * k, 3);
      },
      region: (_s, th) => (Math.cos(th) < -0.35 ? REGION.carbon : REGION.saddle),
      capStart: 'pole',
      capEnd: 'pole',
    });
    // Un rail par demi-coque, à plat dans le chariot.
    const flat = CLAMP.y + 0.008;
    tube(b, [V(side * 0.018, roof(0.12) - 0.026, nose - 0.03), V(side * 0.022, flat, -0.122), V(side * 0.022, flat, -0.178), V(side * 0.032, roof(0.88) - 0.018, tail + 0.035)], {
      front: Y,
      region: REGION.carbon,
      section: (_t, th) => oval(th, 0.0038, 0.0038, 0.0038, 0.0038),
      ds: 0.016,
      radial: 6,
      caps: 'open',
    });
  }
}

/* ---------- Assemblage du cadre ---------- */

export async function triFrame(): Promise<MeshBuilder> {
  const b = new MeshBuilder();
  await monocoque(b);
  await boxes(b);
  baseBar(b);
  bullhorns(b);
  extensions(b);
  seatpost(b);
  saddle(b);
  rearDerailleur(b);
  chain(b);
  calipers(b);
  return b;
}

/* ---------- Roues ---------- */

/** Rayon intérieur du pneu : là où la jante s'arrête. */
const RIM_OUTER = 0.314;

const TAU = Math.PI * 2;

/**
 * Un anneau de la roue pleine : les angles de ses arêtes au rayon `r`, et la zone de chaque intervalle. Les arêtes
 * tournent avec le rayon : les bords des virgules tombent sur elles, lisses à tout angle.
 */
interface Ring {
  r: number;
  angles: number[];
}

/**
 * Surface de révolution autour de l'axe des roues (x) : à chaque anneau, une demi-épaisseur `half` sur les deux faces.
 * `zones[i]` est la couleur de l'intervalle `i` entre deux arêtes, dans la bande qui commence au rayon `r`.
 */
function lathe(b: MeshBuilder, rings: Ring[], half: (r: number) => number, region: (r: number, i: number) => number, lift = 0) {
  const at = (r: number, a: number, side: number) => V(side * (half(r) + lift), r * Math.cos(a), r * Math.sin(a));
  const normal = (r: number, a: number, side: number) => {
    const slope = (half(r + 0.001) - half(r - 0.001)) / 0.002;
    return V(side, -slope * Math.cos(a), -slope * Math.sin(a)).normalize();
  };
  for (const side of [1, -1] as const) {
    for (let k = 0; k + 1 < rings.length; k++) {
      const [in_, out] = [rings[k]!, rings[k + 1]!];
      const n = in_.angles.length - 1;
      for (let i = 0; i < n; i++) {
        const zone = region((in_.r + out.r) / 2, i);
        const quad: [number, number][] = [[in_.r, in_.angles[i]!], [out.r, out.angles[i]!], [out.r, out.angles[i + 1]!], [in_.r, in_.angles[i + 1]!]];
        b.addMesh(
          quad.map(([r, a]) => ({ p: at(r, a, side), n: normal(r, a, side), region: zone, skin: SKIN })),
          side > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2],
        );
      }
    }
  }
}

/** Ce que les deux roues arrière ont en commun : le pneu, le moyeu, le disque de frein et la cassette. */
export function rearHub(): MeshBuilder {
  const b = new MeshBuilder();
  tyreRing(b);
  hubShell(b, true);
  rotor(b, true);
  cassette(b);
  return b;
}

/** Roue arrière d'origine : la même jante haute qu'à l'avant, et vingt rayons plats. */
export function rearSpokes(): MeshBuilder {
  const b = new MeshBuilder();
  const { rimC, depth } = deepRim(b);
  const { flangeL, flangeR } = flanges(true);
  const n = 20;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const side = i % 2 === 0 ? 1 : -1;
    const dir = V(0, Math.cos(a), Math.sin(a));
    const offset = V(0, -Math.sin(a), Math.cos(a)).multiplyScalar(side * 0.008);
    const flange = side > 0 ? flangeL : flangeR;
    tube(b, [dir.clone().multiplyScalar(0.026).add(V(side * flange, 0, 0)).add(offset), dir.clone().multiplyScalar(rimC - depth + 0.003).add(V(side * 0.003, 0, 0))], {
      front: X,
      region: REGION.carbon,
      section: (_t, th) => oval(th, 0.001, 0.001, 0.0022, 0.0022, 2.6),
      ds: 1,
      radial: 6,
      caps: 'open',
    });
  }
  return b;
}

/** Roue pleine (une option), lenticulaire : deux grands arcs au ton du cadre qui disent qu'elle tourne. */
export function discWheel(): MeshBuilder {
  const b = new MeshBuilder();
  // Épaisse au moyeu (sans toucher la cassette, à droite), mince à la jante.
  const half = keys([[0.03, 0.0215], [0.1, 0.0195], [0.27, 0.0128], [RIM_OUTER, 0.0122]]);
  const radii = [0.03, 0.05, 0.075, 0.1, 0.122, 0.145, 0.168, 0.19, 0.214, 0.232, 0.254, 0.274, 0.29, 0.299, 0.306, RIM_OUTER];
  const steps = 96;
  const angles = Array.from({ length: steps + 1 }, (_, i) => (i / steps) * TAU);
  lathe(b, radii.map((r) => ({ r, angles })), half, (r, i) => {
    if (r > 0.299 && r < 0.306) return REGION.frame;
    // Deux arcs opposés d'un peu moins d'un tiers de tour, et un filet clair qui les suit.
    const k = i % (steps / 2);
    if (r > 0.145 && r < 0.19 && k < 30) return REGION.frame;
    if (r > 0.214 && r < 0.232 && k >= 6 && k < 30) return REGION.decal;
    return REGION.carbon;
  });
  // Marquage en blocs clairs près de la jante, posé à fleur sur les deux faces, comme sur la jante avant.
  for (const start of [2.25, 2.25 + Math.PI]) {
    for (let k = 0; k < 4; k++) {
      const from = start + k * 0.2;
      const arc = (r: number): Ring => ({ r, angles: [0, 0.33, 0.67, 1].map((t) => from + 0.15 * t) });
      lathe(b, [arc(0.256), arc(0.283)], half, () => REGION.decal, 0.0006);
    }
  }
  return b;
}

/** La jante haute en carbone : liseré au ton du cadre près du pneu, marquage en blocs clairs. */
function deepRim(b: MeshBuilder) {
  const O = V(0, 0, 0);
  const depth = 0.031;
  const rimC = RIM_OUTER - depth;
  const L = TAU * rimC;
  const halfW = keys([[-depth, 0.0045], [-0.014, 0.0118], [0.012, 0.0142], [depth, 0.0125]]);
  const band = (c: number) => c > 0.62 && c < 0.8;
  const blocks: [number, number][] = [];
  for (const start of [0.06, 0.393, 0.727]) for (let k = 0; k < 3; k++) blocks.push([(start + k * 0.056) * L, (start + k * 0.056 + 0.044) * L]);
  const logo = (s: number, c: number) => c > -0.55 && c < 0.25 && blocks.some(([a, z]) => s >= a && s <= z);
  b.sweep({
    path: circlePath(O, rimC),
    ds: L / 72,
    sCuts: blocks.flat(),
    radial: 12,
    thetaCuts: [0.62, 0.8, -0.55, 0.25].flatMap((c) => [Math.acos(c), -Math.acos(c)]),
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
  return { rimC, depth };
}

/** Roue avant à trois bâtons profilés, jante très haute. */
export function triSpokeWheel(): MeshBuilder {
  const b = new MeshBuilder();
  tyreRing(b);
  const { rimC, depth } = deepRim(b);
  // Trois bâtons en aile, évasés au moyeu et à la jante.
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * TAU + 0.5;
    const dir = V(0, Math.cos(a), Math.sin(a));
    const front = V(0, -Math.sin(a), Math.cos(a));
    const path = polyline([dir.clone().multiplyScalar(0.02), dir.clone().multiplyScalar(rimC - depth + 0.012)]);
    const chord = keys([[0, 0.05], [0.1, 0.031], [0.45, 0.02], [0.8, 0.026], [1, 0.052]]);
    const thick = keys([[0, 0.017], [0.2, 0.0105], [0.8, 0.008], [1, 0.0075]]);
    b.sweep({
      path,
      ds: 0.018,
      radial: 12,
      front,
      section: (s, th) => {
        const t = s / path.length;
        return oval(th, chord(t), chord(t), thick(t), thick(t), 1.9);
      },
      region: REGION.carbon,
    });
  }
  hubShell(b, false);
  rotor(b, false);
  return b;
}

const circlePath = (center: Vector3, r: number) => {
  return curve((t) => center.clone().add(V(0, r * Math.cos(t * TAU), r * Math.sin(t * TAU))), 192);
};

/* ---------- Pédalier ---------- */

/** Mono-plateau aéro de 54 dents : un disque plein, cerclé d'un filet métal, sur les mêmes manivelles. */
export function triCrankset(): MeshBuilder {
  const b = new MeshBuilder();
  const O = V(0, 0, 0);
  plate(b, O, -0.074, -0.07, round(0.1025, 72), 0, REGION.carbon, { rim: false, inward: false });
  plate(b, O, -0.0737, -0.0703, toothed(54, 0.1036, 0.108, [[0.06, 0], [0.32, 1], [0.64, 1], [0.9, 0]]), 0.1025, REGION.carbon, { bore: false });
  plate(b, O, -0.0746, -0.074, round(0.094, 56), 0.0905, REGION.alloy, { rim: false, bore: false, inward: false });
  plate(b, O, -0.0752, -0.074, round(0.052, 32), 0.048, REGION.frame, { rim: false, bore: false, inward: false });
  crankArms(b);
  return b;
}

export async function buildTriBike(out: string) {
  const anchors = [
    [BIKE_NODE.saddle, TRI_FIT.saddle],
    [BIKE_NODE.hoodL, TRI_FIT.hoodL],
    [BIKE_NODE.hoodR, TRI_FIT.hoodR],
    [BIKE_NODE.padL, TRI_FIT.aero!.padL],
    [BIKE_NODE.padR, TRI_FIT.aero!.padR],
    [BIKE_NODE.gripL, TRI_FIT.aero!.gripL],
    [BIKE_NODE.gripR, TRI_FIT.aero!.gripR],
  ] as const;
  const extras = [
    { name: BIKE_NODE.rearSpokes, on: 'rear', mesh: rearSpokes() },
    { name: BIKE_NODE.rearDisc, on: 'rear', mesh: discWheel() },
    { name: BIKE_NODE.rearBottle, on: 'frame', mesh: saddleBottle() },
    { name: BIKE_NODE.frontBottle, on: 'frame', mesh: frontBottle() },
  ] as const;
  return writeBike(out, 'bike-tri', { frame: await triFrame(), front: triSpokeWheel(), rear: rearHub(), cranks: triCrankset(), extras }, anchors);
}
