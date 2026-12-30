/**
 * Pose du cycliste sur son vélo : positions des articulations pour un angle de pédalier donné.
 *
 * Le même calcul sert deux fois : le script de génération pose l'avatar dans cette position avant de le lier
 * à son squelette, et le moteur le refait à chaque image pour animer le pédalage. À l'angle de référence, l'avatar
 * animé coïncide donc exactement avec le modèle, et les déformations restent faibles sur tout le tour de pédale.
 *
 * Aucun import : le script de génération (Node) charge ce fichier directement.
 */

export interface V3 {
  x: number;
  y: number;
  z: number;
}

export const v3 = (x: number, y: number, z: number): V3 => ({ x, y, z });
export const add = (a: V3, b: V3): V3 => v3(a.x + b.x, a.y + b.y, a.z + b.z);
export const sub = (a: V3, b: V3): V3 => v3(a.x - b.x, a.y - b.y, a.z - b.z);
export const scale = (a: V3, k: number): V3 => v3(a.x * k, a.y * k, a.z * k);
export const dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: V3, b: V3): V3 => v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
export const length = (a: V3) => Math.hypot(a.x, a.y, a.z);
export const dist = (a: V3, b: V3) => length(sub(a, b));
export const normalize = (a: V3): V3 => scale(a, 1 / (length(a) || 1));
/** Somme pondérée : `o + Σ dirs[i] * ks[i]`. */
export const offset = (o: V3, ...terms: [V3, number][]): V3 =>
  terms.reduce((p, [d, k]) => add(p, scale(d, k)), o);

/** Repère orthonormé d'un os : `y` le long de l'os, `x` au plus près de `hint` (le côté gauche), `z = x × y`. */
export interface Basis {
  x: V3;
  y: V3;
  z: V3;
}

export function aimBasis(dir: V3, hint: V3 = v3(1, 0, 0)): Basis {
  const y = normalize(dir);
  let x = sub(hint, scale(y, dot(hint, y)));
  if (length(x) < 1e-6) x = sub(v3(0, 0, 1), scale(y, y.z));
  x = normalize(x);
  return { x, y, z: cross(x, y) };
}

/**
 * Cinématique inverse à deux segments en 3D : position de l'articulation intermédiaire (genou, coude) entre
 * `root` et `target`, pliée du côté de `pole`. Hors de portée, le membre se tend vers la cible.
 */
export function twoBone(root: V3, target: V3, l1: number, l2: number, pole: V3): V3 {
  const axis = sub(target, root);
  const d = Math.min(Math.max(length(axis), Math.abs(l1 - l2) + 1e-6), l1 + l2 - 1e-6);
  const u = normalize(axis);
  const cosA = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const bend = normalize(sub(pole, scale(u, dot(pole, u))));
  return offset(root, [u, l1 * cosA], [bend, l1 * sinA]);
}

/** Points d'appui fournis par le vélo, dans son repère. */
export interface BikeFit {
  saddle: V3;
  hoodL: V3;
  hoodR: V3;
  /** Axe du pédalier. */
  bb: V3;
  crankLength: number;
  /** Demi-écartement des pédales (distance de l'axe du vélo au centre de chaque pédale). */
  pedalHalfWidth: number;
  /** La forme de la main du personnage : absente, celle du cycliste (`hood`). */
  hands?: HandShape;
  /** Les prolongateurs, s'il y en a : assis, les coudes posent sur les coussinets et les mains tiennent les poignées. */
  aero?: AeroBars;
}

/** Appuis des prolongateurs : dessus des coussinets et milieu des poignées. */
export interface AeroBars {
  padL: V3;
  padR: V3;
  gripL: V3;
  gripR: V3;
}

/** Du dessus du coussinet à l'articulation du coude posé dessus, en m : la chair de l'avant-bras. */
const ELBOW_ON_PAD = 0.04;
const elbowOn = (pad: V3): V3 => offset(pad, [v3(0, 1, 0), ELBOW_ON_PAD]);
/** Sur les prolongateurs : assis seulement ; en danseuse, on reprend les cocottes. */
const tucked = (fit: BikeFit, stance: Stance) => (stance.lift === 0 ? fit.aero : undefined);
/** Une forme de main des modèles (`tools/assets/hand.ts`) : `hood`, le cycliste ; `relaxed`, le personnage du garage. */
export type HandShape = 'hood' | 'relaxed';

/**
 * Chaque main modelée, main gauche : son repère dans celui de son os (`ahead` en avant, `back` le dos, `across` vers
 * l'auriculaire), et la poignée qu'elle enserre, en coordonnées de ce repère (milieu, puis axe vers l'auriculaire, en
 * biais dans la paume comme un bâton de ski). La main droite en est le miroir. Un test des modèles vérifie ces valeurs.
 */
export const HAND_MESH = {
  hood: {
    ahead: v3(0.0556, 0.7307, 0.6805),
    back: v3(0.9897, 0.0499, -0.1344),
    across: v3(0.1321, -0.6809, 0.7204),
    grip: { centre: v3(0.103, -0.035, 0.005), axis: v3(-0.64, 0.032, 0.768) },
  },
  relaxed: {
    ahead: v3(-0.0311, 0.9988, 0.0391),
    back: v3(0.6211, 0.05, -0.7821),
    across: v3(0.7831, 0, 0.6219),
    grip: { centre: v3(0.092, -0.0405, 0.005), axis: v3(-0.572, 0.146, 0.807) },
  },
} as const;

/**
 * L'inclinaison de la main sur un prolongateur : un peu moins que la poignée (55°, `GRIP_DIR` de `tools/assets/tri-bike.ts`),
 * les doigts descendent vers l'avant au lieu de pointer à l'horizontale.
 */
export const AERO_GRIP_PITCH = 46 * (Math.PI / 180);

/** Mesures du corps, en m. Les longueurs d'os de l'avatar en sont tirées. */
export interface Body {
  thigh: number;
  shin: number;
  /** De la cheville à l'avant-pied (point d'appui sur la pédale), le long du pied. */
  foot: number;
  /** Hauteur de la cheville au-dessus de la semelle. */
  ankleHeight: number;
  /** Épaisseur semelle et pédale entre l'axe de la pédale et l'avant-pied. */
  pedalStack: number;
  pelvis: number;
  spine: number;
  chest: number;
  neck: number;
  head: number;
  upperArm: number;
  forearm: number;
  hand: number;
  hipHalfWidth: number;
  shoulderHalfWidth: number;
  /** Les épaules sont un peu sous la base du cou, le long du buste. */
  shoulderDrop: number;
  /** Centre des hanches par rapport au point d'assise. */
  hipAboveSaddle: number;
  hipAheadOfSaddle: number;
}

export const DEFAULT_BODY: Body = {
  thigh: 0.44,
  shin: 0.43,
  foot: 0.13,
  ankleHeight: 0.075,
  pedalStack: 0.03,
  pelvis: 0.11,
  spine: 0.2,
  chest: 0.22,
  neck: 0.125,
  head: 0.17,
  upperArm: 0.3,
  forearm: 0.27,
  hand: 0.105,
  hipHalfWidth: 0.088,
  shoulderHalfWidth: 0.17,
  shoulderDrop: 0.062,
  hipAboveSaddle: 0.078,
  hipAheadOfSaddle: 0.025,
};

export type Joint =
  | 'root' | 'lumbar' | 'thorax' | 'neckBase' | 'headBase' | 'headTop'
  | 'hip_l' | 'knee_l' | 'ankle_l' | 'ball_l'
  | 'hip_r' | 'knee_r' | 'ankle_r' | 'ball_r'
  | 'shoulder_l' | 'elbow_l' | 'wrist_l' | 'knuckle_l'
  | 'shoulder_r' | 'elbow_r' | 'wrist_r' | 'knuckle_r';

/** Os du squelette : de l'articulation `from` vers `to`, rattaché à `parent`. Ordre : parents d'abord. */
export const SKELETON = [
  { bone: 'pelvis', from: 'root', to: 'lumbar', parent: null },
  { bone: 'spine', from: 'lumbar', to: 'thorax', parent: 'pelvis' },
  { bone: 'chest', from: 'thorax', to: 'neckBase', parent: 'spine' },
  { bone: 'neck', from: 'neckBase', to: 'headBase', parent: 'chest' },
  { bone: 'head', from: 'headBase', to: 'headTop', parent: 'neck' },
  { bone: 'thigh_l', from: 'hip_l', to: 'knee_l', parent: 'pelvis' },
  { bone: 'shin_l', from: 'knee_l', to: 'ankle_l', parent: 'thigh_l' },
  { bone: 'foot_l', from: 'ankle_l', to: 'ball_l', parent: 'shin_l' },
  { bone: 'thigh_r', from: 'hip_r', to: 'knee_r', parent: 'pelvis' },
  { bone: 'shin_r', from: 'knee_r', to: 'ankle_r', parent: 'thigh_r' },
  { bone: 'foot_r', from: 'ankle_r', to: 'ball_r', parent: 'shin_r' },
  { bone: 'upperarm_l', from: 'shoulder_l', to: 'elbow_l', parent: 'chest' },
  { bone: 'forearm_l', from: 'elbow_l', to: 'wrist_l', parent: 'upperarm_l' },
  { bone: 'hand_l', from: 'wrist_l', to: 'knuckle_l', parent: 'forearm_l' },
  { bone: 'upperarm_r', from: 'shoulder_r', to: 'elbow_r', parent: 'chest' },
  { bone: 'forearm_r', from: 'elbow_r', to: 'wrist_r', parent: 'upperarm_r' },
  { bone: 'hand_r', from: 'wrist_r', to: 'knuckle_r', parent: 'forearm_r' },
] as const satisfies readonly { bone: string; from: Joint; to: Joint; parent: string | null }[];

export type BoneName = (typeof SKELETON)[number]['bone'];

export interface Pose {
  joints: Record<Joint, V3>;
  /** Repère de chaque os (y le long de l'os, x vers la gauche). */
  bases: Record<BoneName, Basis>;
  /** Angle du buste au-dessus de l'horizontale, en radians. */
  torsoAngle: number;
}

/** Inclinaison du pied (pointe vers le bas, en radians) selon l'angle du pédalier : talon bas en poussée, pointe basse en remontée. */
export const footPitch = (crank: number) => 0.26 - 0.2 * Math.sin(crank);

const DEG = Math.PI / 180;
/** Le buste s'arrondit : le bassin bascule plus que le haut du dos. */
const PELVIS_EXTRA = 22 * DEG;
const SPINE_EXTRA = 6 * DEG;
const CHEST_EXTRA = -9 * DEG;
/** Cou tendu vers l'avant et tête presque droite : le regard reste sur la route. */
const NECK_ANGLE = 38 * DEG;
const HEAD_ANGLE = 74 * DEG;
/** Coudes souples : 94 % de la longueur des bras entre épaule et poignet, l'avant-bras descend vers la main sans casser le poignet. */
const REACH = 0.94;
/** Coudes rentrés, presque à l'aplomb des épaules, comme sur les cocottes en vrai : ce qu'ils s'écartent en se pliant. */
const ELBOW_OUT = 0.08;
/** Vers où se plie le coude d'un bras sur sa cocotte. */
export const elbowPole = (side: 1 | -1): V3 => v3(side * ELBOW_OUT, -0.5, -0.8);

/**
 * Attitude du coureur. Assis, le bassin se balance sur la selle à chaque coup de pédale : la hanche qui pousse descend
 * et avance, le bassin se déporte de son côté, et bascule un peu vers l'avant quand une pédale arrive en haut (la hanche
 * fléchit davantage) ; le dos amortit et la tête reste en place. En danseuse, le bassin se lève
 * de la selle, les bras se tendent et le bassin bascule vers la jambe qui pousse, les épaules compensant un peu en sens
 * inverse. Tout est nul à l'angle de référence (manivelles à l'horizontale), où le modèle est lié au squelette.
 */
export interface Stance {
  /** Hauteur dont le bassin quitte la selle, en m. */
  lift: number;
  /** Part de la longueur des bras entre épaule et poignet. */
  reach: number;
  /** Au plus fort d'un coup de pédale : roulis et lacet du bassin et roulis du buste, en radians. */
  pelvisRock: number;
  pelvisTwist: number;
  chestRock: number;
  /** Bascule du bassin vers l'avant à chaque pédale en haut (deux fois par tour), en radians. */
  pelvisTilt: number;
  /** Déport du bassin du côté qui pousse, en m. */
  pelvisShift: number;
}
/**
 * Assis, à plein balancier (effort marqué). Les mesures en laboratoire donnent environ 2° de roulis et 3° de lacet à
 * 200 W (Sauer et al., 2007) : un peu plus ici, sinon rien ne se voit à la distance de la caméra de poursuite.
 */
export const SEATED: Stance = { lift: 0, reach: REACH, pelvisRock: 4 * DEG, pelvisTwist: 5 * DEG, chestRock: -1.5 * DEG, pelvisShift: 0.008, pelvisTilt: 3 * DEG };
/** Assis, bassin immobile : en roue libre ou pied à terre. */
export const SEATED_STILL: Stance = { ...SEATED, pelvisRock: 0, pelvisTwist: 0, chestRock: 0, pelvisShift: 0, pelvisTilt: 0 };
export const STANDING: Stance = { lift: 0.04, reach: 0.97, pelvisRock: 2.25 * DEG, pelvisTwist: 2.5 * DEG, chestRock: -3 * DEG, pelvisShift: 0, pelvisTilt: 0 };
/** Part du déport du bassin qui reste au milieu du dos ; au cou, plus rien. */
const SHIFT_AT_THORAX = 0.25;

const dirAt = (angle: number) => v3(0, Math.sin(angle), Math.cos(angle));
const LEFT = v3(1, 0, 0);
/** Axe « gauche » incliné de `roll` radians autour de l'axe du vélo (positif : le côté gauche monte). */
const leftRolled = (roll: number) => v3(Math.cos(roll), Math.sin(roll), 0);

/** Vers où vont les phalanges sur une cocotte : la main un peu plongeante. */
export const HOOD_DIR: V3 = v3(0, Math.sin(-0.225), Math.cos(-0.225));

/**
 * Prise des cocottes : poignet en arrière, au-dessus et en dehors du point d'appui, la main un peu plongeante. La paume
 * se pose derrière le bec et les doigts passent sous la cocotte (la main est modelée pour, `tools/assets/hand.ts`).
 */
function handTargets(hood: V3, side: 1 | -1): { wrist: V3; knuckle: V3 } {
  const wrist = offset(hood, [v3(side, 0, 0), 0.027], [v3(0, 1, 0), 0.039], [v3(0, 0, 1), -0.0445]);
  return { wrist, knuckle: offset(wrist, [HOOD_DIR, 0.1]) };
}

/** Le poignet de la main posée sur la cocotte `hood` (la gauche ou la droite, selon son côté). */
export const hoodWrist = (hood: V3): V3 => handTargets(hood, hood.x >= 0 ? 1 : -1).wrist;

/**
 * Une main d'une autre forme que celle du cycliste, tournée comme la sienne quand ses phalanges vont vers `dir` : la
 * direction de ses phalanges et l'axe « gauche » de son os.
 */
export function turnedHand(shape: HandShape, side: 1 | -1, dir: V3): { y: V3; x: V3 } {
  return handBone(shape, side, palmOf('hood', side, aimBasis(dir, LEFT)));
}

interface Torso {
  root: V3;
  lumbar: V3;
  thorax: V3;
  neckBase: V3;
  pelvis: Basis;
  spine: Basis;
  chest: Basis;
}

/** `v` roulé de `roll` (le côté gauche monte) autour de l'axe du vélo, puis tourné de `yaw` autour de la verticale. */
function rolledAndTurned(v: V3, roll: number, yaw: number): V3 {
  const x = v.x * Math.cos(roll) - v.y * Math.sin(roll);
  const y = v.x * Math.sin(roll) + v.y * Math.cos(roll);
  return v3(x * Math.cos(yaw) + v.z * Math.sin(yaw), y, v.z * Math.cos(yaw) - x * Math.sin(yaw));
}

/** `rock` : -1 quand la pédale gauche est en bas, 1 quand elle est en haut. */
function torso(fit: BikeFit, body: Body, angle: number, stance: Stance, rock = 0): Torso {
  const seat = offset(fit.saddle, [v3(0, 1, 0), body.hipAboveSaddle + stance.lift], [v3(0, 0, 1), body.hipAheadOfSaddle]);
  const shift = -stance.pelvisShift * rock;
  // Le bassin roule sur la selle, sous les hanches : basculé vers l'avant, leur centre avance un peu.
  const tilt = stance.pelvisTilt * rock * rock;
  const root = offset(seat, [LEFT, shift], [v3(0, 0, 1), body.hipAboveSaddle * Math.sin(tilt)]);
  // Le bassin tourne d'un bloc ; sans quoi le roulis d'un os penché ne ferait presque pas monter la hanche.
  const roll = stance.pelvisRock * rock;
  const yaw = stance.pelvisTwist * rock;
  const still = aimBasis(dirAt(angle + PELVIS_EXTRA - tilt), LEFT);
  const pelvis: Basis = { x: rolledAndTurned(still.x, roll, yaw), y: rolledAndTurned(still.y, roll, yaw), z: rolledAndTurned(still.z, roll, yaw) };
  const lumbar = offset(root, [pelvis.y, body.pelvis]);
  // Le dos revient vers l'axe du vélo vertèbre après vertèbre : chaque os vise sa place, à sa longueur.
  const thoraxAt = offset(seat, [dirAt(angle + PELVIS_EXTRA), body.pelvis], [dirAt(angle + SPINE_EXTRA), body.spine]);
  const neckAt = offset(thoraxAt, [dirAt(angle + CHEST_EXTRA), body.chest]);
  const spineDir = normalize(sub(offset(thoraxAt, [LEFT, shift * SHIFT_AT_THORAX]), lumbar));
  const thorax = offset(lumbar, [spineDir, body.spine]);
  const chestDir = normalize(sub(neckAt, thorax));
  const neckBase = offset(thorax, [chestDir, body.chest]);
  return {
    root,
    lumbar,
    thorax,
    neckBase,
    pelvis,
    spine: aimBasis(spineDir, add(pelvis.x, LEFT)),
    chest: aimBasis(chestDir, leftRolled(stance.chestRock * rock)),
  };
}

function shoulder(t: Torso, body: Body, side: 1 | -1): V3 {
  return offset(t.neckBase, [t.chest.x, side * body.shoulderHalfWidth], [t.chest.y, -body.shoulderDrop]);
}

/**
 * Angle du buste pour que les bras atteignent les cocottes un peu fléchis. Le buste qui se couche rapproche les
 * épaules des mains : la distance croît avec l'angle, une dichotomie suffit.
 */
export function solveTorsoAngle(fit: BikeFit, body: Body = DEFAULT_BODY, stance: Stance = SEATED): number {
  // Couché sur les prolongateurs, c'est le bras seul qui fixe le buste : l'épaule à sa longueur du coude posé.
  const aero = tucked(fit, stance);
  const wrist = aero ? elbowOn(aero.padL) : handTargets(fit.hoodL, 1).wrist;
  const want = aero ? body.upperArm : stance.reach * (body.upperArm + body.forearm);
  let lo = 5 * DEG;
  let hi = 85 * DEG;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (dist(shoulder(torso(fit, body, mid, stance), body, 1), wrist) < want) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Bras d'un côté : coude, main, et l'axe « gauche » de l'os de la main (dont l'avant-bras prend la moitié de la rotation). */
interface Arm {
  elbow: V3;
  hand: { wrist: V3; knuckle: V3 };
  left: V3;
}

/** Repère d'une main dans l'espace : en avant, le dos, vers l'auriculaire. */
interface Palm {
  ahead: V3;
  back: V3;
  across: V3;
}

/** La somme `a.x · u + a.y · v + a.z · w` : des coordonnées `a` posées sur les axes `u`, `v`, `w`. */
const along = (a: V3, u: V3, v: V3, w: V3): V3 => offset(v3(0, 0, 0), [u, a.x], [v, a.y], [w, a.z]);

/** La main droite est le miroir de la gauche : dans le repère de l'os, seul `x` change de signe. */
const mirrored = (v: V3, side: 1 | -1): V3 => v3(v.x * side, v.y, v.z);

/** Les axes `x` et `y` de l'os d'une main de forme `shape` dont le repère doit être `palm`. */
function handBone(shape: HandShape, side: 1 | -1, palm: Palm): { x: V3; y: V3 } {
  const mesh = HAND_MESH[shape];
  const [a, b, c] = [mirrored(mesh.ahead, side), mirrored(mesh.back, side), mirrored(mesh.across, side)];
  return {
    x: offset(v3(0, 0, 0), [palm.ahead, a.x], [palm.back, b.x], [palm.across, c.x]),
    y: offset(v3(0, 0, 0), [palm.ahead, a.y], [palm.back, b.y], [palm.across, c.y]),
  };
}

/** Le repère d'une main dont l'os a les axes `bone`. */
function palmOf(shape: HandShape, side: 1 | -1, bone: Basis): Palm {
  const mesh = HAND_MESH[shape];
  const of = (v: V3) => along(mirrored(v, side), bone.x, bone.y, bone.z);
  return { ahead: of(mesh.ahead), back: of(mesh.back), across: of(mesh.across) };
}

/**
 * La main sur la poignée d'un prolongateur : la poignée dans le creux des doigts, l'index en haut et l'auriculaire en
 * bas, la paume vers l'intérieur. `toGrip` : du poignet au milieu de la poignée.
 */
export function aeroHand(shape: HandShape, side: 1 | -1): { x: V3; y: V3; toGrip: V3 } {
  const { centre, axis } = HAND_MESH[shape].grip;
  // Dans le repère de la main : l'axe de la poignée, le dos redressé contre lui, et leur produit.
  const a = normalize(axis);
  const b = normalize(sub(v3(0, 1, 0), scale(a, a.y)));
  const c = cross(a, b);
  // Dans l'espace : la poignée vers l'auriculaire redescend, le dos de la main regarde dehors et un peu en haut.
  const down = scale(dirAt(AERO_GRIP_PITCH), -1);
  const out = v3(side, 0.3, 0);
  const back = normalize(sub(out, scale(down, dot(out, down))));
  // Le repère d'une main gauche est indirect (avant, dos, travers), celui d'une droite direct.
  const third = side === 1 ? cross(back, down) : cross(down, back);
  const to = (v: V3) => along(v3(dot(v, a), dot(v, b), dot(v, c)), down, back, third);
  const palm = { ahead: to(v3(1, 0, 0)), back: to(v3(0, 1, 0)), across: to(v3(0, 0, 1)) };
  return { ...handBone(shape, side, palm), toGrip: along(centre, palm.ahead, palm.back, palm.across) };
}

/** Coude et main d'un bras, d'après l'épaule. */
function armOf(fit: BikeFit, stance: Stance, body: Body, sh: V3, side: 1 | -1): Arm {
  const shape = fit.hands ?? 'hood';
  const aero = tucked(fit, stance);
  if (aero) {
    // Le bras garde sa longueur : le coude est à `upperArm` de l'épaule, au plus près de son coussinet.
    const elbow = offset(sh, [normalize(sub(elbowOn(side === 1 ? aero.padL : aero.padR), sh)), body.upperArm]);
    const { x, y, toGrip } = aeroHand(shape, side);
    const wrist = offset(elbow, [normalize(sub(sub(side === 1 ? aero.gripL : aero.gripR, toGrip), elbow)), body.forearm]);
    return { elbow, hand: { wrist, knuckle: offset(wrist, [y, body.hand]) }, left: x };
  }
  const hand = handTargets(side === 1 ? fit.hoodL : fit.hoodR, side);
  const elbow = twoBone(sh, hand.wrist, body.upperArm, body.forearm, elbowPole(side));
  if (shape === 'hood') return { elbow, hand, left: LEFT };
  // Une autre forme de main se tourne comme celle du cycliste sur sa cocotte.
  const { x, y } = turnedHand(shape, side, sub(hand.knuckle, hand.wrist));
  return { elbow, hand: { wrist: hand.wrist, knuckle: offset(hand.wrist, [y, body.hand]) }, left: x };
}

/**
 * Pose complète pour un angle de pédalier `crank` (radians ; 0 : pédale gauche en haut, croissant vers l'avant).
 * `torsoAngle` vient de {@link solveTorsoAngle}, calculé une fois par couple vélo et avatar.
 */
export function solvePose(fit: BikeFit, crank: number, torsoAngle: number, body: Body = DEFAULT_BODY, stance: Stance = SEATED): Pose {
  // La jambe gauche est en haut à 0 : la hanche gauche est alors levée et en retrait, elle descend et avance en poussant.
  const t = torso(fit, body, torsoAngle, stance, Math.cos(crank));
  const neckDir = dirAt(NECK_ANGLE);
  const headBase = offset(t.neckBase, [neckDir, body.neck]);
  const headTop = offset(headBase, [dirAt(HEAD_ANGLE), body.head]);

  const joints = { root: t.root, lumbar: t.lumbar, thorax: t.thorax, neckBase: t.neckBase, headBase, headTop } as Record<Joint, V3>;
  const bases = { pelvis: t.pelvis, spine: t.spine, chest: t.chest } as Record<BoneName, Basis>;
  bases.neck = aimBasis(neckDir, LEFT);
  bases.head = aimBasis(sub(headTop, headBase), LEFT);

  for (const [s, side, phase] of [['l', 1, 0], ['r', -1, Math.PI]] as const) {
    // Jambe : pédale, avant-pied, cheville, puis genou par cinématique inverse, plié vers l'avant.
    const a = crank + phase;
    const pitch = footPitch(a);
    const fwd = v3(0, -Math.sin(pitch), Math.cos(pitch));
    const up = v3(0, Math.cos(pitch), Math.sin(pitch));
    const pedal = offset(fit.bb, [LEFT, side * fit.pedalHalfWidth], [v3(0, 1, 0), fit.crankLength * Math.cos(a)], [v3(0, 0, 1), fit.crankLength * Math.sin(a)]);
    const ball = offset(pedal, [up, body.pedalStack]);
    const ankle = offset(ball, [fwd, -body.foot], [up, body.ankleHeight]);
    const hip = offset(t.root, [t.pelvis.x, side * body.hipHalfWidth]);
    const knee = twoBone(hip, ankle, body.thigh, body.shin, v3(side * 0.08, 0.35, 1));
    joints[`hip_${s}`] = hip;
    joints[`knee_${s}`] = knee;
    joints[`ankle_${s}`] = ankle;
    joints[`ball_${s}`] = ball;
    bases[`thigh_${s}`] = aimBasis(sub(knee, hip), LEFT);
    bases[`shin_${s}`] = aimBasis(sub(ankle, knee), LEFT);
    bases[`foot_${s}`] = aimBasis(sub(ball, ankle), LEFT);

    // Bras : épaule, coude ouvert vers l'extérieur et l'arrière, poignet sur la cocotte. Sur les prolongateurs, le coude
    // est sur son coussinet et l'avant-bras file vers la poignée.
    const sh = shoulder(t, body, side);
    const { elbow, hand, left } = armOf(fit, stance, body, sh, side);
    const knuckle = offset(hand.wrist, [normalize(sub(hand.knuckle, hand.wrist)), body.hand]);
    joints[`shoulder_${s}`] = sh;
    joints[`elbow_${s}`] = elbow;
    joints[`wrist_${s}`] = hand.wrist;
    joints[`knuckle_${s}`] = knuckle;
    bases[`upperarm_${s}`] = aimBasis(sub(elbow, sh), LEFT);
    // L'avant-bras prend la moitié de la rotation de la main : sans quoi le poignet se vrille.
    bases[`forearm_${s}`] = aimBasis(sub(hand.wrist, elbow), offset(LEFT, [left, 1]));
    bases[`hand_${s}`] = aimBasis(sub(knuckle, hand.wrist), left);
  }
  return { joints, bases, torsoAngle };
}

/** Angle de pédalier de la pose de référence : jambes à l'horizontale, à mi-chemin des extrêmes de flexion. */
export const BIND_CRANK = Math.PI / 2;
