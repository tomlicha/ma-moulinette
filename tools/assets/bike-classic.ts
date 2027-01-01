/**
 * « La Classique », vélo acier des années 70-80 : tubes ronds fins et tube horizontal de niveau, raccords, tête de
 * fourche et pattes chromés, fourche cintrée, manettes sur le tube diagonal, gaines de frein en boucle au-dessus des
 * cocottes, freins à tirage latéral, jantes basses et 32 rayons, pneus à flancs beiges, selle en cuir et bidon dans son
 * porte-bidon. Aucune marque. Mêmes appuis, pédalier et pédales que le vélo de route (`bike.ts`).
 */
import { CatmullRomCurve3, Vector3 } from 'three';
import { BIKE_NODE, REGION } from '../../src/render/core/asset-contract.ts';
import { BB, FRONT_AXLE, HEAD_TOP, REAR_AXLE, SADDLE_CLAMP, SEAT_DIR, STEER_FWD, STEER_UP, TIRE_R } from './bike-geometry.ts';
import { BIKE_FIT, cassette, chain, crankset, freewheelX, hubShell, lerp, plate, rearDerailleur, round, saddle, tube, writeBike } from './bike.ts';
import { cockpit } from './classic-cockpit.ts';
import { band, pipe } from './classic-parts.ts';
import { circle, curve, keys, MeshBuilder, oval, polyline, roundEnds, type SectionPoint } from './mesh.ts';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const X = V(1, 0, 0);
const Y = V(0, 1, 0);

/* ---------- Géométrie (m) ---------- */

/** Demi-section d'un pneu de 25 mm. */
const TYRE_HALF = 0.0125;
/** Rayons des tubes : diagonal et de selle de 28,6 mm, horizontal de 25,4 mm. */
const DOWN_R = 0.0143;
const TOP_R = 0.0127;
/** Raccord de selle : le tube horizontal en part, de niveau. */
const SEAT_LUG = BB.clone().addScaledVector(SEAT_DIR, 0.556);
const HEAD_LOW = HEAD_TOP.clone().addScaledVector(STEER_UP, -0.165);
/** Point du tube de direction à la hauteur `y`. */
const onSteer = (y: number) => HEAD_TOP.clone().addScaledVector(STEER_UP, (y - HEAD_TOP.y) / STEER_UP.y);
const TOP_JOINT = onSteer(SEAT_LUG.y);
const DOWN_JOINT = onSteer(HEAD_LOW.y + 0.022);
/** Jante basse : milieu et demi-hauteur. */
const RIM_C = 0.3065;
const RIM_DEPTH = 0.0105;
/** Pignons de la roue libre, du grand au petit. */
const FREEWHEEL = [24, 21, 19, 17, 15, 14] as const;

/**
 * Raccord chromé : un manchon autour d'un tube de rayon `r`, depuis le joint `from` et le long de `toward`, dont le bord
 * finit en deux pointes, comme un raccord découpé.
 */
function lug(b: MeshBuilder, from: Vector3, toward: Vector3, r: number, length = 0.042) {
  const dir = toward.clone().sub(from).normalize();
  const radius = r + 0.0016;
  b.sweep({
    path: polyline([from, from.clone().addScaledVector(dir, length)]),
    ds: length / 9,
    radial: 24,
    front: Math.abs(dir.x) > 0.9 ? Y : X,
    section: (s, th) => {
      // Passé la pointe, le manchon rentre sous la peinture du tube : le raccord dessine son bord sur le tube.
      const edge = length * (0.42 + 0.55 * Math.abs(Math.cos(th)) ** 4);
      const k = s <= edge ? radius : r - 0.001;
      return oval(th, k, k, k, k);
    },
    region: REGION.chrome,
    capStart: 'open',
    capEnd: 'open',
  });
}

/** Cadre et fourche : tubes ronds, raccords, pattes chromées. */
function frameTubes(b: MeshBuilder) {
  pipe(b, [HEAD_LOW, HEAD_TOP], 0.0172);
  pipe(b, [TOP_JOINT, SEAT_LUG], TOP_R);
  pipe(b, [DOWN_JOINT, BB], DOWN_R);
  pipe(b, [BB, SEAT_LUG.clone().addScaledVector(SEAT_DIR, 0.014)], DOWN_R);
  // Deux filets clairs sur le tube de selle et le tube diagonal.
  const bandAt = (a: Vector3, z: Vector3, t: number, r: number, width: number) =>
    pipe(b, [a.clone().lerp(z, t - width / 2), a.clone().lerp(z, t + width / 2)], r + 0.0004, r + 0.0004, REGION.frameAlt, { radial: 20, ds: 0.02 });
  bandAt(BB, SEAT_LUG, 0.62, DOWN_R, 0.11);
  bandAt(BB, DOWN_JOINT, 0.64, DOWN_R, 0.17);

  // Raccords.
  band(b, HEAD_TOP.clone().addScaledVector(STEER_UP, -0.006), STEER_UP, 0.0192, 0.012);
  band(b, HEAD_LOW.clone().addScaledVector(STEER_UP, 0.006), STEER_UP, 0.0192, 0.012);
  lug(b, TOP_JOINT, SEAT_LUG, TOP_R);
  lug(b, SEAT_LUG, TOP_JOINT, TOP_R);
  lug(b, DOWN_JOINT, BB, DOWN_R);
  lug(b, SEAT_LUG.clone().addScaledVector(SEAT_DIR, 0.016), BB, DOWN_R, 0.05);
  lug(b, BB, DOWN_JOINT, DOWN_R);
  lug(b, BB, SEAT_LUG, DOWN_R);
  // Boîtier de pédalier.
  pipe(b, [V(-0.035, BB.y, 0), V(0.035, BB.y, 0)], 0.021, 0.021, REGION.frame, { radial: 22, front: Y });
  for (const x of [-0.037, 0.037]) band(b, V(x, BB.y, 0), X, 0.022, 0.006);

  // Bases, haubans, ponts et pattes.
  for (const side of [1, -1]) {
    const drop = V(side * 0.063, REAR_AXLE.y, REAR_AXLE.z);
    pipe(b, [V(side * 0.026, BB.y, -0.012), drop.clone().add(V(0, 0, 0.026))], 0.0108, 0.0072, REGION.frame, { radial: 12 });
    pipe(b, [SEAT_LUG.clone().add(V(side * 0.014, -0.012, -0.006)), drop.clone().add(V(0, 0.022, 0.012))], 0.0074, 0.0062, REGION.frame, { radial: 12 });
    dropout(b, drop, V(0, 0.6, 1).normalize());
  }
  pipe(b, [brakeBridge().clone().setX(0.03), brakeBridge().clone().setX(-0.03)], 0.0055, 0.0055, REGION.chrome, { radial: 10, front: Y });

  fork(b);
}

/** Le pont des haubans, où tient le frein arrière : au-dessus du pneu. */
function brakeBridge(): Vector3 {
  const top = SEAT_LUG.clone().add(V(0, -0.012, -0.006));
  const low = REAR_AXLE.clone().add(V(0, 0.022, 0.012));
  const along = low.clone().sub(top);
  let t = 0;
  while (top.clone().addScaledVector(along, t).distanceTo(REAR_AXLE) > TIRE_R + 0.028 && t < 1) t += 0.005;
  return top.addScaledVector(along, t);
}

/** Patte chromée : une petite plaque autour de l'axe, prolongée vers le tube. */
function dropout(b: MeshBuilder, axle: Vector3, toward: Vector3) {
  pipe(b, [axle.clone().addScaledVector(toward, -0.006), axle.clone().addScaledVector(toward, 0.034)], 0.0095, 0.0068, REGION.chrome, { radial: 12, ds: 0.02 });
}

/** Fourche : un pivot, une tête chromée et deux fourreaux cintrés au bout chromé. */
function fork(b: MeshBuilder) {
  const crown = HEAD_LOW.clone().addScaledVector(STEER_UP, -0.014);
  pipe(b, [HEAD_TOP.clone().addScaledVector(STEER_UP, 0.012), crown], 0.0127, 0.0127, REGION.chrome);
  // La tête de fourche, large et plate.
  tube(b, [crown.clone().add(V(0.05, -0.003, 0)), crown.clone().add(V(-0.05, -0.003, 0))], {
    front: STEER_UP,
    region: REGION.chrome,
    section: (t, th) => oval(th, 0.012, 0.012, 0.016, 0.016, 3).map((v) => v * roundEnds(t, 0, 1, 0.16)) as SectionPoint,
    ds: 0.01,
    radial: 18,
    caps: 'pole',
  });
  for (const side of [1, -1]) {
    const from = crown.clone().add(V(side * 0.037, -0.008, 0));
    const axle = V(side * 0.051, FRONT_AXLE.y, FRONT_AXLE.z);
    // Dans l'axe de direction sous la tête, puis le fourreau s'avance de plus en plus jusqu'à l'axe de la roue.
    const rake = FRONT_AXLE.z - onSteer(FRONT_AXLE.y).z;
    const blade = (t: number) => {
      const p = onSteer(lerp(from.y, axle.y, t));
      return p.setZ(p.z + rake * t ** 2.4).setX(lerp(from.x, axle.x, t));
    };
    const path = curve(blade, 40);
    b.sweep({
      path,
      ds: 0.02,
      radial: 14,
      front: STEER_FWD,
      sCuts: [path.length * 0.7],
      section: (s, th) => {
        const t = s / path.length;
        const r = lerp(0.0125, 0.0072, t * t);
        return oval(th, r * lerp(1.15, 1, t), r * lerp(1.15, 1, t), r, r);
      },
      region: (s) => (s > path.length * 0.7 ? REGION.chrome : REGION.frame),
      capStart: 'flat',
      capEnd: 'flat',
    });
    dropout(b, axle, blade(0.85).sub(axle).normalize());
  }
}

/** Frein à tirage latéral : deux bras autour du pneu, leurs patins sur la jante, l'axe au centre. */
function caliperBrake(b: MeshBuilder, axle: Vector3, pivot: Vector3, ahead: number) {
  const up = pivot.clone().sub(axle).normalize();
  const out = V(0, -up.z, up.y).multiplyScalar(ahead);
  const centre = pivot.clone().addScaledVector(out, 0.016);
  pipe(b, [pivot, centre.clone().addScaledVector(out, 0.004)], 0.006, 0.006, REGION.chrome, { radial: 10, front: Y });
  const pad = axle.clone().addScaledVector(up, RIM_C + 0.002);
  for (const side of [1, -1]) {
    const arm = new CatmullRomCurve3([centre, centre.clone().add(V(side * 0.024, 0, 0)).addScaledVector(up, 0.004), pad.clone().add(V(side * 0.026, 0, 0)).addScaledVector(up, 0.028), pad.clone().add(V(side * 0.019, 0, 0))]);
    tube(b, arm.getSpacedPoints(10), { front: X, region: REGION.chrome, section: (_t, th) => oval(th, 0.0045, 0.0045, 0.0032, 0.0032, 3), ds: 0.012, radial: 8 });
    pipe(b, [pad.clone().add(V(side * 0.02, 0, 0)).addScaledVector(out, -0.012), pad.clone().add(V(side * 0.02, 0, 0)).addScaledVector(out, 0.014)], 0.0045, 0.0045, REGION.rubber, { radial: 8, front: Y });
  }
  return centre;
}

/** Dérailleur avant à l'ancienne : un collier sur le tube de selle et une fourchette étroite autour de la chaîne. */
function frontCage(b: MeshBuilder) {
  const clamp = BB.clone().addScaledVector(SEAT_DIR, 0.15);
  band(b, clamp, SEAT_DIR, DOWN_R + 0.003, 0.012);
  pipe(b, [clamp.clone().add(V(-DOWN_R, 0, 0)), V(-0.066, 0.4, clamp.z + 0.012)], 0.0048, 0.0038, REGION.chrome, { radial: 8 });
  for (const x of [-0.064, -0.08]) {
    tube(b, [V(x, 0.392, -0.042), V(x, 0.388, 0.03)], { front: Y, region: REGION.chrome, section: (t, th) => oval(th, 0.012, 0.01, 0.0016, 0.0016, 4).map((v) => v * roundEnds(t, 0, 1, 0.12)) as SectionPoint, ds: 0.01, radial: 10, caps: 'pole' });
  }
}

/** Les deux manettes de dérailleur, sur le tube diagonal. */
function shifters(b: MeshBuilder) {
  const dir = BB.clone().sub(DOWN_JOINT).normalize();
  const at = DOWN_JOINT.clone().addScaledVector(dir, 0.13);
  for (const side of [1, -1]) {
    const boss = at.clone().add(V(side * (DOWN_R + 0.006), 0, 0));
    pipe(b, [at.clone().add(V(side * (DOWN_R - 0.002), 0, 0)), boss.clone().add(V(side * 0.003, 0, 0))], 0.0095, 0.0095, REGION.chrome, { radial: 14, front: Y });
    pipe(b, [boss, boss.clone().add(V(side * 0.006, 0.052, -0.02))], 0.0042, 0.0032, REGION.chrome, { radial: 8 });
  }
}

/** Bidon blanc dans un porte-bidon en fil. */
function bottle(b: MeshBuilder) {
  const dir = BB.clone().sub(DOWN_JOINT).normalize();
  const above = V(0, -dir.z, dir.y);
  if (above.y < 0) above.negate();
  const top = DOWN_JOINT.clone().addScaledVector(dir, 0.215).addScaledVector(above, DOWN_R + 0.036);
  const bottom = top.clone().addScaledVector(dir, 0.19);
  tube(b, [top, bottom], {
    front: above,
    region: (t) => (t < 0.13 ? REGION.chrome : t > 0.42 && t < 0.62 ? REGION.frame : REGION.decal),
    sCuts: [0.13, 0.42, 0.62],
    section: (t, th) => {
      const r = keys([[0, 0.012], [0.11, 0.016], [0.15, 0.033], [0.95, 0.033], [1, 0.029]])(t);
      return oval(th, r, r, r, r);
    },
    ds: 0.018,
    radial: 18,
    caps: 'flat',
  });
  for (const t of [0.34, 0.86]) {
    const centre = top.clone().lerp(bottom, t);
    b.sweep({
      path: circle(centre, dir, above, 0.0355),
      ds: 0.018,
      radial: 6,
      front: dir,
      section: (_s, th) => oval(th, 0.0026, 0.0026, 0.0026, 0.0026),
      region: REGION.chrome,
    });
    pipe(b, [centre.clone().addScaledVector(above, -0.0355), centre.clone().addScaledVector(above, -0.038 - 0.001)], 0.004, 0.004, REGION.chrome, { radial: 6, front: X });
  }
}

async function classicFrame(): Promise<MeshBuilder> {
  const b = new MeshBuilder();
  frameTubes(b);
  // Tige de selle ronde et son collier.
  pipe(b, [SEAT_LUG, SADDLE_CLAMP.clone().addScaledVector(SEAT_DIR, -0.004)], 0.0132, 0.0132, REGION.chrome);
  const crown = HEAD_LOW.clone().addScaledVector(STEER_UP, -0.014).addScaledVector(STEER_FWD, 0.02);
  const bridge = brakeBridge();
  caliperBrake(b, FRONT_AXLE, crown, 1);
  const rear = caliperBrake(b, REAR_AXLE, bridge.clone().add(V(0, 0, -0.008)), -1);
  const along = SEAT_LUG.y + TOP_R + 0.0016;
  cockpit(b, { fork: crown, rear, along, topFront: TOP_JOINT.z });
  // Les colliers qui tiennent la gaine arrière sur le tube horizontal.
  for (const z of [0.25, -0.02]) pipe(b, [V(0, SEAT_LUG.y, z - 0.004), V(0, SEAT_LUG.y, z + 0.004)], TOP_R + 0.0038, TOP_R + 0.0038, REGION.chrome, { radial: 16, front: Y });
  saddle(b, { wide: 0.066, under: REGION.saddle, rails: REGION.chrome });
  // Les rivets de la selle en cuir, au troussequin.
  for (const [x, z] of [[0.047, -0.31], [0, -0.326], [-0.047, -0.31]] as const) {
    plate(b, V(0, SADDLE_CLAMP.y + 0.034, z), x - 0.004, x + 0.004, round(0.0042, 8), 0, REGION.chrome);
  }
  shifters(b);
  bottle(b);
  frontCage(b);
  rearDerailleur(b, REGION.chrome);
  chain(b);
  return b;
}

/** Pneu à flancs beiges : la bande de roulement noire, les flancs `gum`. */
function gumTyre(b: MeshBuilder) {
  const c = TIRE_R - TYRE_HALF;
  const edge = Math.acos(0.55);
  b.sweep({
    path: circle(V(0, 0, 0), X, Y, c),
    ds: (2 * Math.PI * c) / 72,
    radial: 14,
    thetaCuts: [edge, -edge],
    front: Y,
    section: (_s, th) => oval(th, TYRE_HALF, TYRE_HALF, TYRE_HALF, TYRE_HALF, 2.1),
    region: (_s, th) => (Math.cos(th) > 0.55 ? REGION.rubber : REGION.gum),
  });
}

/** Jante basse en aluminium, à flancs droits. */
function boxRim(b: MeshBuilder) {
  b.sweep({
    path: circle(V(0, 0, 0), X, Y, RIM_C),
    ds: (2 * Math.PI * RIM_C) / 96,
    radial: 12,
    front: Y,
    section: (_s, th) => oval(th, RIM_DEPTH, RIM_DEPTH, 0.0105, 0.0105, 3.2),
    region: REGION.chrome,
  });
}

/** 32 rayons ronds, croisés : chacun part de la flasque en biais. */
function crossedSpokes(b: MeshBuilder, rear: boolean) {
  const flange = { l: rear ? 0.048 : 0.032, r: rear ? 0.019 : 0.032 };
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    const side = i % 2 === 0 ? 1 : -1;
    const lead = Math.floor(i / 2) % 2 === 0 ? 1 : -1;
    const hub = a + lead * 1.15;
    pipe(
      b,
      [V(side * (side > 0 ? flange.l : flange.r), 0.024 * Math.cos(hub), 0.024 * Math.sin(hub)), V(side * 0.003, (RIM_C - RIM_DEPTH) * Math.cos(a), (RIM_C - RIM_DEPTH) * Math.sin(a))],
      0.001,
      0.001,
      REGION.chrome,
      { radial: 5, ds: 1, front: X },
    );
  }
}

/** Roue (repère local : moyeu à l'origine) ; derrière, la roue libre de six pignons. */
function classicWheel(rear: boolean): MeshBuilder {
  const b = new MeshBuilder();
  gumTyre(b);
  boxRim(b);
  hubShell(b, rear, REGION.chrome);
  crossedSpokes(b, rear);
  if (rear) cassette(b, FREEWHEEL, freewheelX(FREEWHEEL), REGION.chrome);
  return b;
}

export async function buildClassicBike(out: string) {
  const anchors = [[BIKE_NODE.saddle, BIKE_FIT.saddle], [BIKE_NODE.hoodL, BIKE_FIT.hoodL], [BIKE_NODE.hoodR, BIKE_FIT.hoodR]] as const;
  return writeBike(out, 'bike', { frame: await classicFrame(), front: classicWheel(false), rear: classicWheel(true), cranks: crankset(REGION.chrome) }, anchors);
}
