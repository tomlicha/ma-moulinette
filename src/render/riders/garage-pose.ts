/**
 * Poses du personnage du garage de l'accueil (docs/design/accueil-garage.md) : debout, les bras qui font quelque chose.
 * Elles partent de la pose debout du coureur (`solveStandPose`) et ne changent que les bras, par cinématique inverse de
 * l'épaule vers une cible : la vue mêle ensuite les jambes de la marche et les bras du geste.
 *
 * Repère de l'avatar : y vers le haut, z vers l'avant, x vers la gauche ; origine au sol sous le bassin.
 * Aucun import de three.js : le calcul se teste seul.
 */
import { add, aimBasis, DEFAULT_BODY, normalize, offset, solvePose, solveTorsoAngle, sub, twoBone, v3, type BikeFit, type Body, type Pose, type V3 } from './rider-pose';
import { solveStandPose } from './run-pose';
import type { FitGesture } from '../../domain/garage/fit';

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

/**
 * Penché sur le vélo ou les chaussures pour y installer un appareil : les deux mains devant lui, vers le bas. La vue
 * incline en plus tout le corps vers l'avant autour des pieds.
 */
export function solveTendPose(body: Body = DEFAULT_BODY): Pose {
  let p = solveStandPose(body);
  for (const s of ['l', 'r'] as const) p = withArm(p, s, v3(sgn(s) * 0.13, 0.92, 0.42), v3(sgn(s) * 0.6, 0, -0.6), v3(0, -0.7, 0.7), body);
  return p;
}

/**
 * Où vont les poignets pour un geste d'essai au vestiaire, d'après la pose debout : le bas du maillot (deux mains), le
 * côté du casque, la tempe (lunettes), les hanches (il regarde ses pieds), les mains jointes devant la poitrine.
 */
export function fitTargets(g: FitGesture, body: Body = DEFAULT_BODY): [Side, V3][] {
  const j = solveStandPose(body).joints;
  const hip = j.root.y;
  switch (g) {
    case 'torso':
      return [['l', v3(0.12, hip + 0.08, 0.17)], ['r', v3(-0.12, hip + 0.08, 0.17)]];
    case 'head':
      return [['r', add(j.headTop, v3(-0.11, -0.07, 0.02))]];
    case 'eyes':
      return [['r', add(j.headBase, v3(-0.07, 0.1, 0.12))]];
    case 'feet':
      return [['l', v3(0.17, hip + 0.03, 0.02)], ['r', v3(-0.17, hip + 0.03, 0.02)]];
    case 'hands':
      return [['l', v3(0.03, j.thorax.y - 0.12, 0.3)], ['r', v3(-0.03, j.thorax.y - 0.12, 0.3)]];
  }
}

/** Le geste d'essai à son plus fort ; la vue le mêle à la pose du moment selon son avancement. */
export function solveFitPose(g: FitGesture, body: Body = DEFAULT_BODY): Pose {
  let p = solveStandPose(body);
  for (const [s, target] of fitTargets(g, body)) {
    const pole = v3(sgn(s) * 0.8, -0.6, -0.3);
    p = withArm(p, s, target, pole, g === 'feet' ? v3(sgn(s) * 0.2, -1, -0.3) : g === 'torso' ? v3(0, -1, 0.1) : undefined, body);
  }
  return p;
}

/** Respiration (période 4 s), appui d'une jambe sur l'autre (7 s) et coups d'œil, au vestiaire, à l'instant `t` (s). */
const MODEL_LOOKS: readonly (readonly [number, number])[] = [[0, 0], [2.2, 0], [2.8, 0.3], [4.6, 0.3], [5.3, -0.22], [7, -0.22], [7.6, 0], [11, 0]];
export function modelLifeAt(t: number): { breath: number; shift: number; look: number } {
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
  return { breath: 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / 4), shift: Math.sin((2 * Math.PI * t) / 7), look };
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

/**
 * Au repos, adossé au mur : bras croisés (la main gauche sous le coude droit, la droite sur le bras gauche), la cheville
 * droite croisée devant la gauche, pointe au sol. L'inclinaison du corps vers le mur est donnée par la vue (tout le
 * personnage pivote autour de ses pieds).
 */
export function solveLeanPose(body: Body = DEFAULT_BODY): Pose {
  let p = solveStandPose(body);
  p = withArm(p, 'l', v3(-0.07, 1.17, 0.18), v3(1, -0.7, 0.2), v3(-0.45, 0, -0.9), body);
  p = withArm(p, 'r', v3(0.09, 1.21, 0.21), v3(-1, -0.7, 0.2), v3(0.5, -0.2, -0.85), body);
  return withLeg(p, 'r', v3(0.13, body.ankleHeight + 0.07, 0.12), 0.75, v3(0.25, 0, 1), body);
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

/** Les os du bras gauche seul (la main qui tient le guidon quand il pousse le vélo). */
export const LEFT_ARM_BONES = ['upperarm_l', 'forearm_l', 'hand_l'] as const;

/** Où est le poignet quand la main tient une cocotte : un peu en arrière et au-dessus du point d'appui. */
const gripAt = (hood: V3): V3 => offset(hood, [v3(0, 1, 0), 0.03], [v3(0, 0, 1), -0.085]);

/**
 * Il décroche le vélo : la main gauche va à la cocotte gauche, la droite à la selle. `origin` : où est le pied du vélo
 * (sous le pédalier) dans le repère du personnage ; hors de portée, les bras se tendent vers leur cible.
 */
export function solveUnhookPose(fit: BikeFit, origin: V3, body: Body = DEFAULT_BODY): Pose {
  let p = solveStandPose(body);
  p = withArm(p, 'l', add(origin, gripAt(fit.hoodL)), v3(0.7, -0.6, 0), undefined, body);
  return withArm(p, 'r', add(origin, offset(fit.saddle, [v3(0, 0, 1), 0.08])), v3(-0.7, -0.6, 0), undefined, body);
}

/** Il pousse le vélo à sa droite, écarté de `side` m : la main gauche tient la cocotte gauche, la plus proche de lui. */
export function solvePushPose(fit: BikeFit, side: number, body: Body = DEFAULT_BODY): Pose {
  return withArm(solveStandPose(body), 'l', add(v3(-side, 0, 0), gripAt(fit.hoodL)), v3(0.7, -0.6, 0), undefined, body);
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
export function solveStraddlePose(fit: BikeFit, body: Body = DEFAULT_BODY): Pose {
  const toe = body.foot * Math.sin(TIPTOE) + body.ankleHeight * Math.cos(TIPTOE);
  const probe = solvePose(fit, STRADDLE_CRANK, solveTorsoAngle(fit, body), body);
  const hip = probe.joints.hip_l;
  const ankle = v3(hip.x + 0.1, toe, hip.z + 0.02);
  const reach = body.thigh + body.shin;
  const across = Math.hypot(ankle.x - hip.x, ankle.z - hip.z);
  const drop = Math.max(0, hip.y - (toe + 0.985 * Math.sqrt(reach * reach - across * across)));
  const lowered: BikeFit = { ...fit, saddle: v3(fit.saddle.x, fit.saddle.y - drop, fit.saddle.z) };
  const seated = solvePose(lowered, STRADDLE_CRANK, solveTorsoAngle(lowered, body), body);
  return withLeg(seated, 'l', ankle, TIPTOE, v3(0.1, 0.3, 1), body);
}

/** Pose `base` dont la main droite ajuste le casque, du côté droit de la tête. */
export function solveHelmetPose(base: Pose, body: Body = DEFAULT_BODY): Pose {
  const { headBase, headTop } = base.joints;
  const centre = offset(headBase, [sub(headTop, headBase), 0.5]);
  return withArm(base, 'r', offset(centre, [v3(-1, 0, 0), 0.16], [v3(0, 1, 0), -0.03], [v3(0, 0, 1), 0.04]), v3(-1, -0.2, -0.3), undefined, body);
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
