/**
 * Pose du coureur à pied : positions des articulations pour une phase de foulée donnée, sur le même squelette que le
 * cycliste (`rider-pose.ts`). Mêmes repères : y vers le haut, z vers l'avant, x vers la gauche ; origine au sol sous le
 * bassin. Les os gardent les longueurs de l'avatar (`DEFAULT_BODY`) : seules leurs orientations et la position du
 * bassin changent, comme pour le pédalage.
 *
 * Une foulée compte deux pas : à la phase 0, le pied gauche se pose ; à 0,5, le droit. Chaque jambe passe une part
 * du cycle au sol (`stance`), puis la ramène vers l'avant (le talon remonte haut derrière en courant). Les bras
 * balancent à l'opposé des jambes, coudes pliés en courant, presque tendus en marchant.
 *
 * Aucun import de three.js : le calcul se teste seul.
 */
import { aimBasis, DEFAULT_BODY, normalize, offset, sub, twoBone, v3, type Basis, type Body, type BoneName, type Joint, type Pose, type V3 } from './rider-pose';

/** Allure de la foulée : de quoi décrire la course, la marche et l'arrêt avec les mêmes calculs. */
export interface GaitShape {
  /** Part du cycle où le pied est au sol (0 à 1). */
  stance: number;
  /** Où le pied se pose devant la hanche, et où il quitte le sol derrière, en m. */
  reach: number;
  push: number;
  /** Hauteur dont la cheville monte au plus haut du retour de la jambe, en m. */
  lift: number;
  /** Hauteur du talon qui décolle en fin d'appui, en m. */
  heelRise: number;
  /** Hauteur moyenne des hanches et leur oscillation (deux fois par foulée), en m. */
  hipHeight: number;
  bounce: number;
  /** Inclinaison du buste vers l'avant, en radians depuis la verticale. */
  lean: number;
  /** Amplitude du balancement des bras et pliure des coudes, en radians. */
  armSwing: number;
  elbow: number;
  /** Rotation du bassin (autour de la verticale) à chaque pas, compensée par les épaules, en radians. */
  twist: number;
  /** Écartement des bras sur le côté, en radians (0 : le long du corps). */
  armAbduct?: number;
}

const DEG = Math.PI / 180;

export const RUN_SHAPE: GaitShape = {
  stance: 0.38,
  reach: 0.22,
  push: 0.32,
  lift: 0.32,
  heelRise: 0.1,
  hipHeight: 0.885,
  bounce: 0.03,
  lean: 9 * DEG,
  armSwing: 34 * DEG,
  elbow: 95 * DEG,
  twist: 6 * DEG,
};

export const WALK_SHAPE: GaitShape = {
  stance: 0.62,
  reach: 0.25,
  push: 0.25,
  lift: 0.07,
  heelRise: 0.06,
  hipHeight: 0.895,
  bounce: 0.012,
  lean: 3 * DEG,
  armSwing: 18 * DEG,
  elbow: 22 * DEG,
  twist: 3 * DEG,
};


/** Direction dans le plan de marche, à `angle` radians au-dessus de l'avant (π/2 : vers le haut). */
const dirAt = (angle: number) => v3(0, Math.sin(angle), Math.cos(angle));

/** Axe « gauche » tourné de `yaw` autour de la verticale et basculé de `roll` (positif : le côté gauche monte). */
const leftTurned = (yaw: number, roll = 0) => v3(Math.cos(yaw) * Math.cos(roll), Math.sin(roll), -Math.sin(yaw));

/** Fraction lissée de 0 à 1 entre `a` et `b`. */
const smooth = (x: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Où est la cheville d'une jambe, et comment le pied penche (pointe vers le bas, en radians), à la phase `psi` de cette jambe. */
export function footAt(psi: number, g: GaitShape, body: Body = DEFAULT_BODY): { z: number; y: number; pitch: number } {
  const p = ((psi % 1) + 1) % 1;
  if (p < g.stance) {
    // Au sol : le pied recule sous le coureur ; en fin d'appui, le talon décolle et le pied pivote sur l'avant-pied.
    const t = p / g.stance;
    const rise = g.heelRise * smooth(t, 0.55, 1);
    const pitch = Math.asin(Math.min(0.95, rise / body.foot));
    return { z: g.reach - (g.reach + g.push) * t, y: body.ankleHeight + rise, pitch };
  }
  // En l'air : le pied revient vers l'avant ; il monte d'abord derrière (talon vers la fesse en courant), puis se pose.
  const u = (p - g.stance) / (1 - g.stance);
  const z = -g.push + (g.reach + g.push) * (1 - Math.cos(Math.PI * u)) / 2;
  const startY = body.ankleHeight + g.heelRise;
  const y = startY + (body.ankleHeight - startY) * u + g.lift * Math.sin(Math.PI * Math.pow(u, 0.6));
  const pitch = 0.7 * Math.pow(1 - u, 1.5);
  return { z, y, pitch };
}

/** Hauteur des hanches : au plus bas au milieu de chaque appui, au plus haut en l'air. */
export const hipHeightAt = (phase: number, g: GaitShape) => g.hipHeight - g.bounce * Math.cos(4 * Math.PI * (phase - g.stance / 2));

/**
 * Pose complète du coureur à la phase `phase` (0 à 1, pied gauche posé à 0) avec l'allure `g`. Les jambes se plient par
 * cinématique inverse entre la hanche et la cheville ; un pied hors de portée tend la jambe.
 */
export function solveStridePose(phase: number, g: GaitShape, body: Body = DEFAULT_BODY): Pose {
  const cycle = 2 * Math.PI * phase;
  // La jambe gauche est devant à la phase 0 : le bassin tourne vers la droite (sa hanche gauche avance), les épaules à l'inverse.
  const yaw = g.twist * Math.cos(cycle);
  // Le bassin s'abaisse du côté de la jambe qui revient, d'un pas sur l'autre.
  const roll = 0.4 * g.twist * Math.sin(cycle);
  const root = v3(0, hipHeightAt(phase, g), 0);
  const upright = Math.PI / 2 - g.lean;
  const lumbar = offset(root, [dirAt(upright + 2 * DEG), body.pelvis]);
  const thorax = offset(lumbar, [dirAt(upright), body.spine]);
  const neckBase = offset(thorax, [dirAt(upright - 3 * DEG), body.chest]);
  const neckDir = dirAt(upright + 4 * DEG);
  const headBase = offset(neckBase, [neckDir, body.neck]);
  // La tête se redresse : le regard reste à l'horizontale.
  const headTop = offset(headBase, [dirAt(88 * DEG), body.head]);
  const pelvis = aimBasis(sub(lumbar, root), leftTurned(yaw, roll));
  const spine = aimBasis(sub(thorax, lumbar), leftTurned(yaw * 0.3));
  const chest = aimBasis(sub(neckBase, thorax), leftTurned(-yaw * 0.6, -roll * 0.5));

  const joints = { root, lumbar, thorax, neckBase, headBase, headTop } as Record<Joint, V3>;
  const bases = { pelvis, spine, chest } as Record<BoneName, Basis>;
  bases.neck = aimBasis(neckDir, leftTurned(-yaw * 0.3));
  bases.head = aimBasis(sub(headTop, headBase), v3(1, 0, 0));

  for (const [s, side, legPhase] of [['l', 1, 0], ['r', -1, 0.5]] as const) {
    const hip = offset(root, [pelvis.x, side * body.hipHalfWidth]);
    const f = footAt(phase + legPhase, g, body);
    // La trace du pied ne suit pas la rotation du bassin : les deux pieds restent sur leurs rails, symétriques.
    const ankle = v3(side * body.hipHalfWidth, f.y, root.z + f.z);
    const fwd = v3(0, -Math.sin(f.pitch), Math.cos(f.pitch));
    const up = v3(0, Math.cos(f.pitch), Math.sin(f.pitch));
    const ball = offset(ankle, [fwd, body.foot], [up, -body.ankleHeight]);
    const knee = twoBone(hip, ankle, body.thigh, body.shin, v3(side * 0.05, 0.15, 1));
    joints[`hip_${s}`] = hip;
    joints[`knee_${s}`] = knee;
    joints[`ankle_${s}`] = ankle;
    joints[`ball_${s}`] = ball;
    bases[`thigh_${s}`] = aimBasis(sub(knee, hip), v3(1, 0, 0));
    bases[`shin_${s}`] = aimBasis(sub(ankle, knee), v3(1, 0, 0));
    bases[`foot_${s}`] = aimBasis(sub(ball, ankle), v3(1, 0, 0));

    // Bras : il avance quand la jambe opposée avance. Épaule, coude, poignet dans le plan de marche, l'avant-bras un peu
    // rentré vers le buste.
    const sh = offset(neckBase, [chest.x, side * body.shoulderHalfWidth], [chest.y, -body.shoulderDrop]);
    const swing = -side * g.armSwing * Math.cos(cycle);
    const abduct = Math.tan(g.armAbduct ?? 0);
    const upperDir = normalize(v3(side * (0.06 + abduct), -Math.cos(swing), Math.sin(swing)));
    const elbow = offset(sh, [upperDir, body.upperArm]);
    const foreDir = normalize(v3(side * (abduct - 0.18 * Math.sin(g.elbow)), -Math.cos(swing + g.elbow), Math.sin(swing + g.elbow)));
    const wrist = offset(elbow, [foreDir, body.forearm]);
    const knuckle = offset(wrist, [foreDir, body.hand]);
    joints[`shoulder_${s}`] = sh;
    joints[`elbow_${s}`] = elbow;
    joints[`wrist_${s}`] = wrist;
    joints[`knuckle_${s}`] = knuckle;
    bases[`upperarm_${s}`] = aimBasis(sub(elbow, sh), v3(1, 0, 0));
    bases[`forearm_${s}`] = aimBasis(sub(wrist, elbow), v3(1, 0, 0));
    bases[`hand_${s}`] = aimBasis(sub(knuckle, wrist), v3(1, 0, 0));
  }
  return { joints, bases, torsoAngle: upright };
}

/** Debout, à l'arrêt : jambes droites, pieds à plat sous les hanches, bras le long du corps. */
export function solveStandPose(body: Body = DEFAULT_BODY): Pose {
  const g: GaitShape = { ...WALK_SHAPE, stance: 1, reach: 0.01, push: -0.01, heelRise: 0, bounce: 0, lean: 2 * DEG, armSwing: 0, elbow: 12 * DEG, twist: 0, hipHeight: body.thigh + body.shin + body.ankleHeight - 0.012 };
  return solveStridePose(0.25, g, body);
}

/**
 * Pose de liaison du modèle du coureur (`runner.glb`) : debout, bras écartés en A. Bras et tronc restent séparés,
 * sinon la surface du modèle les soude, et un bras qui balance tirerait une toile jusqu'à la hanche.
 */
export function solveBindPose(body: Body = DEFAULT_BODY): Pose {
  const g: GaitShape = { ...WALK_SHAPE, stance: 1, reach: 0.01, push: -0.01, heelRise: 0, bounce: 0, lean: 2 * DEG, armSwing: 0, elbow: 15 * DEG, twist: 0, armAbduct: 38 * DEG, hipHeight: body.thigh + body.shin + body.ankleHeight - 0.012 };
  return solveStridePose(0.25, g, body);
}

/** La longueur d'un os dans la pose : sert aux tests (les os ne s'étirent pas). */
export const boneLength = (pose: Pose, from: Joint, to: Joint) => {
  const d = sub(pose.joints[to], pose.joints[from]);
  return Math.hypot(d.x, d.y, d.z);
};
