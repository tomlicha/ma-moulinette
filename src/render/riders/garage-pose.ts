/**
 * Poses du personnage du garage de l'accueil (docs/design/accueil-garage.md) : debout, les bras qui font quelque chose.
 * Elles partent de la pose debout du coureur (`solveStandPose`) et ne changent que les bras, par cinématique inverse de
 * l'épaule vers une cible : la vue mêle ensuite les jambes de la marche et les bras du geste.
 *
 * Repère de l'avatar : y vers le haut, z vers l'avant, x vers la gauche ; origine au sol sous le bassin.
 * Aucun import de three.js : le calcul se teste seul.
 */
import { BIKE_AHEAD_M, BIKE_SIDE_M, mountShift } from '../../domain/garage/director';
import { add, aimBasis, DEFAULT_BODY, elbowPole, HOOD_DIR, hoodWrist, normalize, dist, dot, footPitch, offset, scale, SEATED_STILL, solvePose, solveTorsoAngle, sub, turnedHand, twoBone, v3, type BikeFit, type Body, type Pose, type V3 } from './rider-pose';
import { solveStandPose } from './run-pose';

export type Side = 'l' | 'r';

/** Pose `base` dont le bras `side` va chercher `target` (le poignet), coude plié du côté de `pole`, main dans `handDir`. */
export function withArm(base: Pose, side: Side, target: V3, pole: V3, handDir?: V3, body: Body = DEFAULT_BODY): Pose {
  const joints = { ...base.joints };
  const bases = { ...base.bases };
  const sh = joints[`shoulder_${side}`];
  const elbow = twoBone(sh, target, body.upperArm, body.forearm, pole);
  // Le poignet au bout de l'avant-bras (la cible peut être hors de portée : le bras se tend vers elle).
  const fore = normalize(sub(target, elbow));
  const wrist = offset(elbow, [fore, body.forearm]);
  const hd = normalize(handDir ?? fore);
  const knuckle = offset(wrist, [hd, body.hand]);
  joints[`elbow_${side}`] = elbow;
  joints[`wrist_${side}`] = wrist;
  joints[`knuckle_${side}`] = knuckle;
  bases[`upperarm_${side}`] = aimBasis(sub(elbow, sh), v3(1, 0, 0));
  bases[`forearm_${side}`] = aimBasis(sub(wrist, elbow), v3(1, 0, 0));
  bases[`hand_${side}`] = aimBasis(sub(knuckle, wrist), v3(1, 0, 0));
  return { joints, bases, torsoAngle: base.torsoAngle };
}

/** Le signe du côté : +1 à gauche (x positif), −1 à droite. */
const sgn = (s: Side) => (s === 'l' ? 1 : -1);

/** La main du bras `side` sur sa cocotte, doigts vers `dir` : celle du garage s'y tourne comme en selle (`solvePose`). */
function onHood(pose: Pose, side: Side, fit: BikeFit, dir: V3, body: Body): Pose {
  const shape = fit.hands ?? 'hood';
  if (shape === 'hood') return pose;
  const { x, y } = turnedHand(shape, sgn(side), dir);
  const wrist = pose.joints[`wrist_${side}`];
  const knuckle = offset(wrist, [y, body.hand]);
  return {
    ...pose,
    joints: { ...pose.joints, [`knuckle_${side}`]: knuckle },
    bases: { ...pose.bases, [`forearm_${side}`]: aimBasis(sub(wrist, pose.joints[`elbow_${side}`]), offset(v3(1, 0, 0), [x, 1])), [`hand_${side}`]: aimBasis(y, x) },
  };
}

/**
 * Penché sur le vélo ou les chaussures pour y installer un appareil : les deux mains devant lui, vers le bas. La vue
 * incline en plus tout le corps vers l'avant autour des pieds.
 */
export function solveTendPose(body: Body = DEFAULT_BODY): Pose {
  let p = solveStandPose(body);
  for (const s of ['l', 'r'] as const) p = withArm(p, s, v3(sgn(s) * 0.13, 0.92, 0.42), v3(sgn(s) * 0.6, 0, -0.6), v3(0, -0.7, 0.7), body);
  return p;
}

/** Respiration (période 4 s), appui d'une jambe sur l'autre (7 s) et coups d'œil, au vestiaire, à l'instant `t` (s). */
const MODEL_LOOKS: readonly (readonly [number, number])[] = [[0, 0], [2.2, 0], [2.8, 0.3], [4.6, 0.3], [5.3, -0.22], [7, -0.22], [7.6, 0], [11, 0]];
export function modelLifeAt(t: number): { shift: number; look: number } {
  const loop = MODEL_LOOKS[MODEL_LOOKS.length - 1]![0];
  const u = ((t % loop) + loop) % loop;
  let look = 0;
  for (let k = 1; k < MODEL_LOOKS.length; k++) {
    const [t1, y1] = MODEL_LOOKS[k]!;
    if (u > t1) continue;
    const [t0, y0] = MODEL_LOOKS[k - 1]!;
    const a = (u - t0) / (t1 - t0 || 1);
    look = y0 + (y1 - y0) * a * a * (3 - 2 * a);
    break;
  }
  return { shift: Math.sin((2 * Math.PI * t) / 7), look };
}

/** Point du tableau où la main droite écrit, devant lui, à `phase` (0 à 1) d'un aller-retour du feutre. */
export function writingTarget(phase: number): V3 {
  const a = Math.PI * 2 * phase;
  return v3(-0.1 + 0.07 * Math.sin(a), 1.42 + 0.03 * Math.sin(2 * a), 0.47);
}

/** La main droite au tableau (le feutre en avant), la gauche le long du corps. */
export function solveWritePose(phase: number, body: Body = DEFAULT_BODY): Pose {
  return withArm(solveStandPose(body), 'r', writingTarget(phase), v3(-0.6, -1, 0), v3(0.05, 0.3, 1), body);
}

/** Pose `base` dont la jambe `side` pose la cheville en `ankle`, le pied incliné de `pitch` (rad, pointe vers le bas). */
export function withLeg(base: Pose, side: Side, ankle: V3, pitch: number, pole: V3, body: Body = DEFAULT_BODY): Pose {
  const joints = { ...base.joints };
  const bases = { ...base.bases };
  const hip = joints[`hip_${side}`];
  const knee = twoBone(hip, ankle, body.thigh, body.shin, pole);
  const shin = normalize(sub(ankle, knee));
  const at = offset(knee, [shin, body.shin]);
  const fwd = v3(0, -Math.sin(pitch), Math.cos(pitch));
  const up = v3(0, Math.cos(pitch), Math.sin(pitch));
  const ball = offset(at, [fwd, body.foot], [up, -body.ankleHeight]);
  joints[`knee_${side}`] = knee;
  joints[`ankle_${side}`] = at;
  joints[`ball_${side}`] = ball;
  bases[`thigh_${side}`] = aimBasis(sub(knee, hip), v3(1, 0, 0));
  bases[`shin_${side}`] = aimBasis(sub(at, knee), v3(1, 0, 0));
  bases[`foot_${side}`] = aimBasis(sub(ball, at), v3(1, 0, 0));
  return { joints, bases, torsoAngle: base.torsoAngle };
}

/** La main du bras `side` tournée : `across` est le travers de la paume (l'axe x de son os), l'avant-bras suit. */
function turnHand(pose: Pose, side: Side, across: V3): Pose {
  const { joints, bases } = pose;
  const elbow = joints[`elbow_${side}`];
  const wrist = joints[`wrist_${side}`];
  const knuckle = joints[`knuckle_${side}`];
  return {
    ...pose,
    bases: { ...bases, [`forearm_${side}`]: aimBasis(sub(wrist, elbow), across), [`hand_${side}`]: aimBasis(sub(knuckle, wrist), across) },
  };
}

/**
 * Au repos, adossé au mur, première attitude : la main gauche sur la hanche, le bras droit le long du corps, le pied droit
 * avancé et écarté, le genou souple. L'inclinaison du corps vers le mur est donnée par la vue (tout le personnage pivote
 * autour de ses pieds).
 */
export function solveLeanPose(body: Body = DEFAULT_BODY): Pose {
  return solveRestPose(0, body);
}

/**
 * D'une attitude de repos à l'autre : `k` = 0, main sur la hanche (`solveLeanPose`) ; `k` = 1, bras et chevilles croisés.
 * Les modèles n'ont pas d'os de doigts : croisés, l'avant-bras droit passe devant et au-dessus du gauche, la main droite se
 * pose à plat sur le bras gauche, la gauche se glisse sous le bras droit ; la cheville droite passe devant la gauche, la
 * pointe posée à côté de l'autre chaussure. Entre les deux, les mains et le pied contournent le corps par devant.
 */
export function solveRestPose(k: number, body: Body = DEFAULT_BODY): Pose {
  const stand = solveStandPose(body);
  const j = stand.joints;
  const e = smooth(0, 1, k);
  const path = (from: V3, via: V3, to: V3) => along([[0, from], [0.5, via], [1, to]], k);
  let p = stand;
  // [poignet, côté du coude, doigts, travers de la paume] : sur la hanche ou le long du corps, puis croisé.
  const arms = {
    l: {
      wrist: path(v3(0.205, 1.045, 0.01), v3(0.13, 1.08, 0.23), v3(-0.088, 1.153, 0.16)),
      pole: mix(v3(1, 0, -0.45), v3(0.045, -0.265, 0.09), e),
      dir: mix(v3(-0.3, -0.55, 0.75), v3(-0.4, 0.02, -0.92), e),
      across: mix(v3(1, 0, 0), v3(-0.92, 0, 0.4), e),
    },
    r: {
      wrist: path(j.wrist_r, v3(-0.1, 1.1, 0.27), v3(0.105, 1.225, 0.165)),
      pole: mix(sub(j.elbow_r, j.shoulder_r), v3(-0.045, -0.25, 0.1), e),
      dir: mix(sub(j.knuckle_r, j.wrist_r), v3(0.45, 0.02, -0.89), e),
      across: mix(v3(1, 0, 0), v3(-0.9, 0, -0.45), e),
    },
  };
  for (const s of ['l', 'r'] as const) {
    const a = arms[s];
    p = turnHand(withArm(p, s, a.wrist, a.pole, a.dir, body), s, a.across);
  }
  const ankle = path(v3(-0.15, body.ankleHeight, 0.14), v3(0.02, 0.14, 0.27), v3(0.21, body.ankleHeight + 0.11, 0.12));
  return withLeg(p, 'r', ankle, 0.9 * e, mix(v3(-0.12, 0, 1), v3(0.2, 0, 1), e), body);
}

/**
 * Bras croisés, les mains disparaissent sous le bras d'en face : sans os de doigts, des doigts écartés le traverseraient et
 * ressortiraient de l'autre côté. La vue réduit donc la main d'autant (travers, longueur, épaisseur de son os) à `k` = 1.
 */
export const TUCKED_HAND: V3 = v3(0.55, 0.45, 0.7);

/** Le temps qu'il tient chaque attitude de repos, puis celui qu'il met à passer à l'autre, en s. */
export const REST_HOLD_S = 14;
export const REST_MOVE_S = 1.4;
const REST_LOOP = 2 * (REST_HOLD_S + REST_MOVE_S);

/** L'attitude au temps `t` du repos (`k` de `solveRestPose`), et en train d'en changer ? Il commence main sur la hanche. */
export function restAt(t: number): { k: number; moving: boolean } {
  const u = ((t % REST_LOOP) + REST_LOOP) % REST_LOOP;
  const half = REST_LOOP / 2;
  const v = u % half;
  const moving = v >= REST_HOLD_S;
  const done = moving ? (v - REST_HOLD_S) / REST_MOVE_S : 0;
  return { k: u < half ? done : 1 - done, moving };
}

/** Au temps `t` du repos, dans combien de secondes il change d'attitude (0 s'il est en train). */
export function restWait(t: number): number {
  const half = REST_LOOP / 2;
  const v = ((t % half) + half) % half;
  return Math.max(0, REST_HOLD_S - v);
}

/** Les coups d'œil au repos : [instant (s), tourné de (rad, + vers sa gauche)], en boucle. */
const GLANCES: readonly (readonly [number, number])[] = [[0, 0], [3, 0], [3.6, 0.6], [5.2, 0.6], [6.1, -0.55], [7.6, -0.55], [8.2, 0], [10.5, 0]];
const GLANCE_LOOP = GLANCES[GLANCES.length - 1]![0];

/** La tête au temps `t` du cycle des coups d'œil : tournée de combien, et en train de tourner ? */
export function glanceAt(t: number): { yaw: number; moving: boolean } {
  const u = ((t % GLANCE_LOOP) + GLANCE_LOOP) % GLANCE_LOOP;
  for (let k = 1; k < GLANCES.length; k++) {
    const [t1, y1] = GLANCES[k]!;
    if (u > t1) continue;
    const [t0, y0] = GLANCES[k - 1]!;
    const a = (u - t0) / (t1 - t0 || 1);
    const e = a * a * (3 - 2 * a);
    return { yaw: y0 + (y1 - y0) * e, moving: y0 !== y1 };
  }
  return { yaw: 0, moving: false };
}

/** Au temps `t` du cycle, dans combien de secondes la tête se met à tourner (0 si elle tourne déjà). */
export function glanceWait(t: number): number {
  const u = ((t % GLANCE_LOOP) + GLANCE_LOOP) % GLANCE_LOOP;
  for (let k = 1; k < GLANCES.length; k++) {
    const [t0, y0] = GLANCES[k - 1]!;
    const [t1, y1] = GLANCES[k]!;
    if (y0 === y1) continue;
    if (u >= t0 && u < t1) return 0;
    if (u < t0) return t0 - u;
  }
  return GLANCE_LOOP - u + firstMoveStart();
}

/** Début du premier mouvement du cycle, en s. */
function firstMoveStart(): number {
  for (let k = 1; k < GLANCES.length; k++) if (GLANCES[k - 1]![1] !== GLANCES[k]![1]) return GLANCES[k - 1]![0];
  return 0;
}

/** Les os d'un bras : ceux que le geste remplace dans la pose de la marche. */
export const ARM_BONES = ['upperarm_l', 'forearm_l', 'hand_l', 'upperarm_r', 'forearm_r', 'hand_r'] as const;

/** Les os que remplace la tenue du vélo : le buste se penche avec les bras, les jambes gardent la marche. */
export const HOLD_BONES = ['spine', 'chest', 'neck', 'head', ...ARM_BONES] as const;

/** Où est le poignet quand la main tient une cocotte : un peu en arrière et au-dessus du point d'appui. */
export const gripAt = (hood: V3): V3 => hoodWrist(hood);
/** Vers où vont les doigts quand il tient le vélo, à côté de lui. */
const HOLD_DIR = v3(0, -0.2, 1);

/** Penché sur le vélo pour le tenir : le buste basculé vers l'avant depuis les lombaires, en rad. */
const HOLD_BEND = 0.5;

/** Pose `base` dont tout ce qui est au-dessus des lombaires bascule de `angle` rad vers l'avant ; la tête reste droite. */
function withBend(base: Pose, angle: number): Pose {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const turn = (d: V3) => v3(d.x, d.y * c - d.z * s, d.z * c + d.y * s);
  const pivot = base.joints.lumbar;
  const moved = (j: V3) => add(pivot, turn(sub(j, pivot)));
  const joints = { ...base.joints };
  const bases = { ...base.bases };
  for (const j of ['thorax', 'neckBase', 'shoulder_l', 'shoulder_r'] as const) joints[j] = moved(base.joints[j]);
  for (const j of ['headBase', 'headTop'] as const) joints[j] = add(joints.neckBase, sub(base.joints[j], base.joints.neckBase));
  for (const b of ['spine', 'chest'] as const) {
    const { x, y, z } = base.bases[b];
    bases[b] = { x: turn(x), y: turn(y), z: turn(z) };
  }
  return { joints, bases, torsoAngle: base.torsoAngle };
}

/**
 * Il tient le vélo, pour le décrocher puis le pousser : penché vers le guidon, une main sur chaque cocotte. `origin` : où
 * est le pied du vélo (sous le pédalier) dans le repère du personnage, le vélo à sa droite.
 */
export function solveHoldPose(fit: BikeFit, origin: V3, body: Body = DEFAULT_BODY): Pose {
  let p = withBend(solveStandPose(body), HOLD_BEND);
  for (const [s, hood] of [['l', fit.hoodL], ['r', fit.hoodR]] as const) {
    p = onHood(withArm(p, s, add(origin, gripAt(hood)), v3(sgn(s) * 0.7, -0.3, -0.6), HOLD_DIR, body), s, fit, HOLD_DIR, body);
  }
  return p;
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a: V3, b: V3, t: number) => add(a, scale(sub(b, a), t));

/** Un chemin lisse par les clés [instant, valeur] (Catmull-Rom), à vitesse nulle aux deux bouts. */
function along(keys: readonly (readonly [number, V3])[], k: number): V3 {
  const i = Math.max(1, keys.findIndex(([t]) => k <= t));
  if (k >= keys[keys.length - 1]![0]) return keys[keys.length - 1]![1];
  const [t0, p0] = keys[i - 1]!;
  const [t1, p1] = keys[i]!;
  const slope = (j: number): V3 => {
    // Aux bouts, et avant ou après un palier (deux clés au même endroit) : à l'arrêt, sans dépassement.
    if (j === 0 || j === keys.length - 1 || dist(keys[j - 1]![1], keys[j]![1]) === 0 || dist(keys[j]![1], keys[j + 1]![1]) === 0) return v3(0, 0, 0);
    return scale(sub(keys[j + 1]![1], keys[j - 1]![1]), 1 / (keys[j + 1]![0] - keys[j - 1]![0]));
  };
  const h = t1 - t0;
  const u = (k - t0) / h;
  const u2 = u * u;
  const u3 = u2 * u;
  return offset(p0, [sub(p1, p0), 3 * u2 - 2 * u3], [slope(i - 1), h * (u3 - 2 * u2 + u)], [slope(i), h * (u3 - u2)]);
}

/** Le plus que le vélo penche vers lui, en rad. */
const MOUNT_LEAN = 0.17;

/** De combien le vélo penche vers lui (rad) à l'avancement `k` de l'enjambement : couché pour la jambe, redressé sous lui. */
export const mountLean = (k: number): number => MOUNT_LEAN * smooth(0, 0.3, k) * (1 - smooth(0.62, 0.95, k));

/** Le point `p` du vélo (repère du vélo, roues au sol) quand il penche de `lean` rad vers la gauche du personnage. */
export const leaned = (p: V3, lean: number): V3 => v3(p.x * Math.cos(lean) + p.y * Math.sin(lean), p.y * Math.cos(lean) - p.x * Math.sin(lean), p.z);

/**
 * Il enjambe le vélo, à l'avancement `k` (0 à 1) : de la tenue à côté (`solveHoldPose`) à l'assise pied à terre
 * (`solveStraddlePose`). Les mains restent aux cocottes ; le pied gauche se rapproche, la jambe droite part en arrière,
 * passe par-dessus la selle et se pose sur la pédale de l'autre côté. Pose rendue dans le repère du personnage, qui est à
 * `mountShift(k)` du vélo.
 */
export function solveMountPose(fit: BikeFit, k: number, body: Body = DEFAULT_BODY): Pose {
  const { side, ahead } = mountShift(k);
  const origin = v3(-side, 0, -ahead);
  const from = solveHoldPose(fit, v3(-BIKE_SIDE_M, 0, -BIKE_AHEAD_M), body);
  const to = solveStraddlePose(fit, body);
  const lean = smooth(0, 0.45, k);
  const seat = smooth(0.5, 1, k);

  // Le bassin suit le vélo ; le buste se couche tôt, ce qui libère la jambe vers l'arrière.
  const joints = { ...from.joints };
  const bases = { ...from.bases };
  joints.root = mix(from.joints.root, add(to.joints.root, origin), seat);
  joints.root = add(joints.root, v3(0, 0.048 * Math.sin(Math.PI * smooth(0.45, 1, k)) - 0.027 * Math.sin(Math.PI * smooth(0, 0.3, k)), 0)); // il plie pour s'élancer, puis monte sur la pointe gauche
  for (const bone of ['pelvis', 'spine', 'chest', 'neck', 'head'] as const) {
    bases[bone] = aimBasis(mix(from.bases[bone].y, to.bases[bone].y, lean), mix(from.bases[bone].x, to.bases[bone].x, lean));
  }
  const chain = [['lumbar', 'root', 'pelvis'], ['thorax', 'lumbar', 'spine'], ['neckBase', 'thorax', 'chest'], ['headBase', 'neckBase', 'neck'], ['headTop', 'headBase', 'head']] as const;
  for (const [joint, parent, bone] of chain) {
    const len = body[bone];
    joints[joint] = offset(joints[parent], [bases[bone].y, len]);
  }
  for (const s of ['l', 'r'] as const) {
    joints[`hip_${s}`] = offset(joints.root, [bases.pelvis.x, sgn(s) * body.hipHalfWidth]);
    joints[`shoulder_${s}`] = offset(joints.neckBase, [bases.chest.x, sgn(s) * body.shoulderHalfWidth], [bases.chest.y, -body.shoulderDrop]);
  }
  let pose: Pose = { joints, bases, torsoAngle: to.torsoAngle };

  // Les mains ne quittent pas les cocottes.
  for (const [s, hood] of [['l', fit.hoodL], ['r', fit.hoodR]] as const) {
    const pole = mix(v3(sgn(s) * 0.7, -0.3, -0.6), elbowPole(sgn(s) === 1 ? 1 : -1), lean);
    const hand = mix(normalize(HOLD_DIR), HOOD_DIR, lean);
    pose = onHood(withArm(pose, s, add(origin, leaned(gripAt(hood), mountLean(k))), pole, hand, body), s, fit, hand, body);
  }

  // Les chevilles se règlent dans le repère du vélo : le pied posé y reste, quoi que fasse le personnage.
  const start = mountShift(0);
  const onBike = (j: V3) => v3(j.x + start.side, j.y, j.z + start.ahead);
  const stepped = v3(0.204, body.ankleHeight, -0.05);
  const left = along([[0, onBike(from.joints.ankle_l)], [0.18, stepped], [0.74, stepped], [1, to.joints.ankle_l]], k);
  const lift = v3(0, 0.03 * (Math.sin(Math.PI * smooth(0, 0.18, k)) + Math.sin(Math.PI * smooth(0.74, 1, k))), 0);
  const right = along(
    [
      [0.015, onBike(from.joints.ankle_r)],
      [0.02, onBike(from.joints.ankle_r)],
      [0.368, v3(0.381, 1.033, -0.584)],
      [0.494, v3(0.254, 1.345, -0.633)],
      [0.587, v3(-0.007, 1.359, -0.589)],
      [0.711, v3(-0.178, 0.864, -0.501)],
      [0.853, v3(-0.21, 0.527, -0.27)],
      [1, to.joints.ankle_r],
    ],
    k,
  );
  const pitchR = footPitch(STRADDLE_CRANK + Math.PI) * smooth(0.6, 1, k);
  // Le bassin monte : il se hisse sur la pointe gauche, le genou d'appui garde un peu de souplesse.
  const pitchL = 0.64 * smooth(0.077, 0.203, k) * (1 - smooth(0.78, 1, k)) + TIPTOE * smooth(0.78, 1, k);
  const toe = v3(0, Math.max(0, body.foot * Math.sin(pitchL) + body.ankleHeight * (Math.cos(pitchL) - 1)) * (1 - smooth(0.78, 1, k)), 0);
  pose = withLeg(pose, 'l', add(add(left, add(lift, toe)), origin), pitchL, v3(0.1, 0.3, 1), body);
  const knee = along([[0, v3(0, 0.3, 1)], [0.36, v3(0, -1, 0.3)], [0.6, v3(-0.4, -0.9, 0.2)], [0.84, v3(-0.2, 0, 1)], [1, v3(-0.08, 0.35, 1)]], k);
  pose = withLeg(pose, 'r', add(right, origin), pitchR, knee, body);
  return withSwungFoot(pose, 'r', knee, smooth(0.04, 0.18, k) * (1 - smooth(0.81, 1, k)), body);
}

/** Pointe du pied en l'air, en rad (négatif : un peu relevée). */
const SWING_POINT = -0.387;

/**
 * Le pied `side` en l'air suit son tibia (la pointe du côté du genou, un peu tendue) au lieu de rester parallèle au sol :
 * de `w` = 0 (le pied de `base`) à 1.
 */
function withSwungFoot(base: Pose, side: Side, pole: V3, w: number, body: Body): Pose {
  const { joints, bases, torsoAngle } = base;
  const ankle = joints[`ankle_${side}`];
  const shin = normalize(sub(ankle, joints[`knee_${side}`]));
  const front = normalize(sub(pole, scale(shin, dot(pole, shin))));
  const fwd = offset(v3(0, 0, 0), [front, Math.cos(SWING_POINT)], [shin, Math.sin(SWING_POINT)]);
  const up = offset(v3(0, 0, 0), [shin, -Math.cos(SWING_POINT)], [front, Math.sin(SWING_POINT)]);
  const swung = offset(ankle, [fwd, body.foot], [up, -body.ankleHeight]);
  // Le mélange garde la longueur du pied.
  const flat = joints[`ball_${side}`];
  const toward = normalize(mix(sub(flat, ankle), sub(swung, ankle), w));
  const ball = offset(ankle, [toward, Math.hypot(body.foot, body.ankleHeight)]);
  return { joints: { ...joints, [`ball_${side}`]: ball }, bases: { ...bases, [`foot_${side}`]: aimBasis(toward, v3(1, 0, 0)) }, torsoAngle };
}

/** Angle du pédalier, quand il enjambe et attend : la pédale droite devant et en haut, prête pour le départ. */
export const STRADDLE_CRANK = 0.9 + Math.PI;

/** Temps pour poser le pied à terre, ou le relever, sur la route, en s. */
const GROUND_S = 0.5;

/** La manivelle d'un coureur qui pose le pied (`grounded` de 0 à 1) : vers celle de la pose posée, par le plus court. */
export function groundedCrank(crank: number, grounded: number): number {
  const turn = 2 * Math.PI;
  const way = ((((STRADDLE_CRANK - crank + Math.PI) % turn) + turn) % turn) - Math.PI;
  return crank + way * grounded;
}

/** Un pas de `dtS` s du pied qui se pose (`target` 1) ou se relève (0). */
export function groundedStep(current: number, target: number, dtS: number): number {
  const step = dtS / GROUND_S;
  return current + Math.sign(target - current) * Math.min(Math.abs(target - current), step);
}

/** Pointe du pied gauche au sol, talon levé, en radians (pointe vers le bas). */
const TIPTOE = 0.5;

/**
 * Pied à terre, assis sur le vélo : fesses sur le nez de la selle, mains aux cocottes, pied droit sur la pédale, pied
 * gauche au sol sur la pointe. Si la selle est trop haute pour que la jambe atteigne le sol, le bassin s'abaisse d'autant
 * (de quelques cm dans la selle) ; tout le haut du corps est recalculé depuis cette assise.
 */
export function solveStraddlePose(bike: BikeFit, body: Body = DEFAULT_BODY): Pose {
  // Arrêté, il tient le cintre de base : on ne s'allonge sur les prolongateurs qu'en roulant.
  const { aero: _aero, ...fit } = bike;
  const toe = body.foot * Math.sin(TIPTOE) + body.ankleHeight * Math.cos(TIPTOE);
  // À l'arrêt, le bassin est d'aplomb : pas de balancier.
  const probe = solvePose(fit, STRADDLE_CRANK, solveTorsoAngle(fit, body), body, SEATED_STILL);
  const hip = probe.joints.hip_l;
  const ankle = v3(hip.x + 0.1, toe, hip.z + 0.02);
  const reach = body.thigh + body.shin;
  const across = Math.hypot(ankle.x - hip.x, ankle.z - hip.z);
  const drop = Math.max(0, hip.y - (toe + 0.985 * Math.sqrt(reach * reach - across * across)));
  const lowered: BikeFit = { ...fit, saddle: v3(fit.saddle.x, fit.saddle.y - drop, fit.saddle.z) };
  const seated = solvePose(lowered, STRADDLE_CRANK, solveTorsoAngle(lowered, body), body, SEATED_STILL);
  return withLeg(seated, 'l', ankle, TIPTOE, v3(0.1, 0.3, 1), body);
}

/** Pose `base` dont la main droite ajuste le casque, du côté droit de la tête. */
export function solveHelmetPose(base: Pose, body: Body = DEFAULT_BODY): Pose {
  const { headBase, headTop } = base.joints;
  const centre = offset(headBase, [sub(headTop, headBase), 0.5]);
  return withArm(base, 'r', offset(centre, [v3(-1, 0, 0), 0.16], [v3(0, 1, 0), -0.03], [v3(0, 0, 1), 0.04]), v3(-0.7, -0.6, 0.6), undefined, body);
}

/** Les gestes de vie en attendant pied à terre : [instant (s), tête tournée de (rad, + vers sa gauche), main au casque (0 à 1)], en boucle. */
const WAIT_LIFE: readonly (readonly [number, number, number])[] = [
  [0, 0, 0],
  [3, 0, 0],
  [3.5, -0.5, 0],
  [4.8, -0.5, 0],
  [5.4, 0, 0],
  [8.5, 0, 0],
  [9.1, 0, 1],
  [10.2, 0, 1],
  [10.8, 0, 0],
  [14, 0, 0],
];
const WAIT_LOOP = WAIT_LIFE[WAIT_LIFE.length - 1]![0];
const stillBetween = (a: readonly number[], b: readonly number[]) => a[1] === b[1] && a[2] === b[2];

/** Ce que fait le personnage après `t` s d'attente : tête tournée, main au casque, et est-ce en mouvement ? */
export function waitLifeAt(t: number): { look: number; helmet: number; moving: boolean } {
  const u = ((t % WAIT_LOOP) + WAIT_LOOP) % WAIT_LOOP;
  for (let k = 1; k < WAIT_LIFE.length; k++) {
    const b = WAIT_LIFE[k]!;
    if (u > b[0]) continue;
    const a = WAIT_LIFE[k - 1]!;
    const x = (u - a[0]) / (b[0] - a[0] || 1);
    const e = x * x * (3 - 2 * x);
    return { look: a[1] + (b[1] - a[1]) * e, helmet: a[2] + (b[2] - a[2]) * e, moving: !stillBetween(a, b) };
  }
  return { look: 0, helmet: 0, moving: false };
}

/** Après `t` s d'attente, dans combien de secondes le prochain geste de vie commence (0 s'il est en cours). */
export function waitLifeWake(t: number): number {
  const u = ((t % WAIT_LOOP) + WAIT_LOOP) % WAIT_LOOP;
  let first = Infinity;
  for (let k = 1; k < WAIT_LIFE.length; k++) {
    const a = WAIT_LIFE[k - 1]!;
    const b = WAIT_LIFE[k]!;
    if (stillBetween(a, b)) continue;
    first = Math.min(first, a[0]);
    if (u >= a[0] && u < b[0]) return 0;
    if (u < a[0]) return a[0] - u;
  }
  return WAIT_LOOP - u + first;
}
