/**
 * Pose du coureur à pied : positions des articulations pour une phase de foulée donnée, sur le même squelette que le
 * cycliste (`rider-pose.ts`). Mêmes repères : y vers le haut, z vers l'avant, x vers la gauche ; origine au sol sous le
 * bassin. Les os gardent les longueurs de l'avatar (`DEFAULT_BODY`) : seules leurs orientations et la position du
 * bassin changent, comme pour le pédalage.
 *
 * Une foulée compte deux pas : à la phase 0, le pied gauche se pose ; à 0,5, le droit. Chaque jambe passe une part
 * du cycle au sol (`stance`) : le pied se pose sur le talon, se met à plat, puis roule sur l'avant-pied, sans glisser
 * quand le corps avance de `strideLength` par foulée. Elle repart ensuite vers l'avant à la vitesse qu'elle avait (le
 * talon remonte haut derrière en courant). En marchant le corps passe par-dessus la jambe d'appui, presque tendue ; en
 * courant il s'y enfonce. Les bras balancent à l'opposé des jambes, les épaules à l'opposé du bassin.
 *
 * En courant le haut du corps accompagne : les épaules tournent franchement et s'inclinent, chacune avance avec son
 * bras et amortit chaque appui, le buste se penche un peu à l'appui, les bras restent détachés du tronc.
 *
 * La course change avec la vitesse (`runShapeAt`) : la foulée s'ouvre, le talon monte plus haut, les bras balancent plus.
 *
 * Aucun import de three.js : le calcul se teste seul.
 */
import { estimatedCadence } from '../../domain/run/stride';
import { DEFAULT_RUNNER } from '../../domain/run/runner-params';
import { aimBasis, DEFAULT_BODY, dot, normalize, offset, sub, twoBone, v3, type Basis, type Body, type BoneName, type Joint, type Pose, type V3 } from './rider-pose';

export interface FootPoint {
  u: number;
  z: number;
  y: number;
}

/** Allure de la foulée : de quoi décrire la course, la marche et l'arrêt avec les mêmes calculs. */
export interface GaitShape {
  /** Part du cycle où le pied est au sol (0 à 1). */
  stance: number;
  /** Où le pied à plat serait devant la hanche quand il se pose, et derrière elle quand il quitte le sol, en m. */
  reach: number;
  push: number;
  /** Hauteur que le retour de la jambe ajoute à la cheville, au plus haut, en m (sans `path`). */
  lift: number;
  /** Boucle de la cheville en l'air, point par point (`u` : part du retour, `z` devant la hanche, `y` au-dessus du
   *  sol, en m), et part de la vitesse au sol qu'elle garde au décollage et à la pose. */
  path?: readonly FootPoint[];
  follow?: number;
  /** Pointe levée quand le talon se pose, et pointe baissée quand l'avant-pied quitte le sol, en radians. */
  strike: number;
  toeOff: number;
  /** Hauteur moyenne des hanches et leur oscillation (deux fois par foulée), en m : positive, elles sont au plus bas
   *  au milieu de l'appui (course) ; négative, au plus haut (marche). */
  hipHeight: number;
  bounce: number;
  /** Déport du bassin au-dessus du pied d'appui, en m. */
  sway: number;
  /** Inclinaison du buste vers l'avant, en radians depuis la verticale. */
  lean: number;
  /** Amplitude du balancement des bras, ce qu'il penche vers l'avant, pliure des coudes et ce qu'elle gagne quand la
   *  main passe devant, en radians. */
  armSwing: number;
  armBias: number;
  elbow: number;
  elbowSwing: number;
  /** Rotation du bassin (autour de la verticale) à chaque pas, compensée par les épaules, en radians. */
  twist: number;
  /** Écartement des bras sur le côté, en radians (0 : le long du corps). */
  armAbduct?: number;
  /** Le haut du corps en course (absents en marche et à l'arrêt). Ce que le coude s'écarte en plus quand le bras part
   *  derrière, en radians, et ce que l'avant-bras rentre vers le milieu quand la main passe devant. */
  armFlare?: number;
  foreIn?: number;
  /** Rotation des épaules autour de la verticale, à l'opposé du bassin, et leur bascule d'un côté à l'autre, en
   *  radians ; sans elles, le buste ne fait que compenser le bassin. */
  shoulderTurn?: number;
  shoulderTilt?: number;
  /** Ce qu'une épaule avance avec son bras, et ce que les deux s'affaissent à l'appui et remontent en l'air, en m. */
  shoulderReach?: number;
  shrug?: number;
  /** Ce que le buste se penche en plus à la fin de l'appui et se redresse en l'air, en radians. */
  nod?: number;
}

const DEG = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** Vitesses, en m/s, des deux allures de course décrites : footing et allure rapide. */
export const JOG_SPEED_MS = 2.5;
export const FAST_SPEED_MS = 5;
/** Vitesses des allures précalculées : le coureur mélange les deux voisines de la sienne. */
export const RUN_SPEEDS: readonly number[] = [JOG_SPEED_MS, 3.125, 3.75, 4.375, FAST_SPEED_MS];

type RunKeys = Omit<GaitShape, 'stance' | 'path'> & { path: readonly FootPoint[] };

/** Footing, vers 9 km/h : foulée déjà ouverte, talon à mi-mollet, bras calmes. */
const JOG: RunKeys = {
  reach: 0.22,
  push: 0.5,
  lift: 0,
  follow: 0.3,
  path: [
    { u: 0.08, z: -0.45, y: 0.18 },
    { u: 0.3, z: -0.38, y: 0.43 },
    { u: 0.65, z: 0.07, y: 0.29 },
  ],
  strike: 5 * DEG,
  toeOff: 52 * DEG,
  hipHeight: 0.895,
  bounce: 0.02,
  sway: 0.012,
  lean: 7 * DEG,
  armSwing: 32 * DEG,
  armBias: -10 * DEG,
  elbow: 88 * DEG,
  elbowSwing: 10 * DEG,
  twist: 7 * DEG,
  armAbduct: 12 * DEG,
  armFlare: 4 * DEG,
  foreIn: 0.27,
  shoulderTurn: 11 * DEG,
  shoulderTilt: 4 * DEG,
  shoulderReach: 0.022,
  shrug: 0.009,
  nod: 1.8 * DEG,
};

/** Allure rapide, vers 18 km/h : talon près de la fesse, genou haut, poussée loin derrière, bras amples. */
const FAST: RunKeys = {
  reach: 0.27,
  push: 0.59,
  lift: 0,
  follow: 0.3,
  path: [
    { u: 0.08, z: -0.515, y: 0.252 },
    { u: 0.31, z: -0.32, y: 0.6 },
    { u: 0.64, z: 0.12, y: 0.38 },
  ],
  strike: 3 * DEG,
  toeOff: 66 * DEG,
  hipHeight: 0.89,
  bounce: 0.025,
  sway: 0.008,
  lean: 10 * DEG,
  armSwing: 48 * DEG,
  armBias: -14 * DEG,
  elbow: 80 * DEG,
  elbowSwing: 14 * DEG,
  twist: 10 * DEG,
  armAbduct: 13 * DEG,
  armFlare: 5 * DEG,
  foreIn: 0.32,
  shoulderTurn: 15 * DEG,
  shoulderTilt: 5 * DEG,
  shoulderReach: 0.03,
  shrug: 0.01,
  nod: 2.2 * DEG,
};

/** Place d'une vitesse entre le footing (0) et l'allure rapide (1) ; sans vitesse lisible, le footing. */
const paceAt = (speedMs: number) => (Number.isFinite(speedMs) ? clamp((speedMs - JOG_SPEED_MS) / (FAST_SPEED_MS - JOG_SPEED_MS), 0, 1) : 0);

/**
 * La foulée de course à `speedMs` : entre le footing et l'allure rapide, la plus proche en dehors. La part du cycle au
 * sol se déduit de la cadence usuelle à cette vitesse : le pied d'appui recule à la vitesse du coureur.
 */
export function runShapeAt(speedMs: number): GaitShape {
  const k = paceAt(speedMs);
  const mix = (a: number, b: number) => a + (b - a) * k;
  const v = mix(JOG_SPEED_MS, FAST_SPEED_MS);
  const reach = mix(JOG.reach, FAST.reach);
  const push = mix(JOG.push, FAST.push);
  const stride = (v * 120) / estimatedCadence(v, 'run', DEFAULT_RUNNER.heightM);
  return {
    stance: clamp((reach + push) / stride, 0.22, 0.42),
    reach,
    push,
    lift: 0,
    follow: mix(JOG.follow!, FAST.follow!),
    path: JOG.path.map((a, i) => {
      const b = FAST.path[i]!;
      return { u: mix(a.u, b.u), z: mix(a.z, b.z), y: mix(a.y, b.y) };
    }),
    strike: mix(JOG.strike, FAST.strike),
    toeOff: mix(JOG.toeOff, FAST.toeOff),
    hipHeight: mix(JOG.hipHeight, FAST.hipHeight),
    bounce: mix(JOG.bounce, FAST.bounce),
    sway: mix(JOG.sway, FAST.sway),
    lean: mix(JOG.lean, FAST.lean),
    armSwing: mix(JOG.armSwing, FAST.armSwing),
    armBias: mix(JOG.armBias, FAST.armBias),
    elbow: mix(JOG.elbow, FAST.elbow),
    elbowSwing: mix(JOG.elbowSwing, FAST.elbowSwing),
    twist: mix(JOG.twist, FAST.twist),
    armAbduct: mix(JOG.armAbduct!, FAST.armAbduct!),
    armFlare: mix(JOG.armFlare!, FAST.armFlare!),
    foreIn: mix(JOG.foreIn!, FAST.foreIn!),
    shoulderTurn: mix(JOG.shoulderTurn!, FAST.shoulderTurn!),
    shoulderTilt: mix(JOG.shoulderTilt!, FAST.shoulderTilt!),
    shoulderReach: mix(JOG.shoulderReach!, FAST.shoulderReach!),
    shrug: mix(JOG.shrug!, FAST.shrug!),
    nod: mix(JOG.nod!, FAST.nod!),
  };
}

/** Les deux allures précalculées qui encadrent `speedMs` (indices de `RUN_SPEEDS`) et le poids de la plus rapide. */
export function runLevelAt(speedMs: number): { low: number; high: number; t: number } {
  const f = paceAt(speedMs) * (RUN_SPEEDS.length - 1);
  const low = Math.min(RUN_SPEEDS.length - 2, Math.floor(f));
  return { low, high: low + 1, t: f - low };
}

export const WALK_SHAPE: GaitShape = {
  stance: 0.62,
  reach: 0.318,
  push: 0.392,
  lift: 0.025,
  strike: 20 * DEG,
  toeOff: 45 * DEG,
  hipHeight: 0.912,
  bounce: -0.021,
  sway: 0.022,
  lean: 3 * DEG,
  armSwing: 20 * DEG,
  armBias: 1 * DEG,
  elbow: 14 * DEG,
  elbowSwing: 15 * DEG,
  twist: 4.5 * DEG,
};

/** Du dessous de la cheville à l'arrière du talon, le long du pied, en m. */
export const HEEL_BACK = 0.05;
/** La pointe de la chaussure de course : à cette distance devant la cheville, et remontée de `TOE_SPRING` (la semelle se relève). */
export const TOE_AHEAD = 0.235;
export const TOE_SPRING = 0.031;
/** Le pied roule de l'avant-pied sur la pointe entre ces deux pointes, en radians (la pointe passe sous l'avant-pied vers 16°). */
const TIP_FROM = 10 * DEG;
const TIP_FULL = 20 * DEG;
/** Parts de l'appui : le pied est à plat à partir de `FLAT_FROM`, le talon décolle à partir de `HEEL_OFF`. */
const FLAT_FROM = 0.16;
const HEEL_OFF = 0.55;

/** Longueur d'une foulée (deux pas), en m, pour laquelle le pied au sol ne glisse pas. */
export const strideLength = (g: GaitShape) => (g.reach + g.push) / g.stance;

/** Direction dans le plan de marche, à `angle` radians au-dessus de l'avant (π/2 : vers le haut). */
const dirAt = (angle: number) => v3(0, Math.sin(angle), Math.cos(angle));

/** Axe « gauche » tourné de `yaw` autour de la verticale et basculé de `roll` (positif : le côté gauche monte). */
const leftTurned = (yaw: number, roll = 0) => v3(Math.cos(yaw) * Math.cos(roll), Math.sin(roll), -Math.sin(yaw));

/** Fraction lissée de 0 à 1 entre `a` et `b`. */
const smooth = (x: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export interface Foot {
  z: number;
  y: number;
  pitch: number;
}

/** La cheville et le pied pendant l'appui, à la part `t` (0 : il se pose, 1 : il quitte le sol). */
function planted(t: number, g: GaitShape, body: Body): Foot {
  // Où serait la cheville d'un pied resté à plat : elle recule sous le corps à la vitesse de la marche.
  const flat = g.reach - (g.reach + g.push) * t;
  const heelDown = g.strike * (1 - smooth(t, 0, FLAT_FROM));
  const heelUp = g.toeOff * smooth(t, HEEL_OFF, 1);
  const pitch = heelUp - heelDown;
  // Le pied pivote sur ce qui touche le sol : le talon tant que la pointe est levée, puis l'avant-pied ou, quand le pied
  // bascule, la pointe de la chaussure, qui dépasse l'avant-pied et s'enfoncerait sinon dans la route.
  const sin = Math.sin(pitch);
  const cos = Math.cos(pitch);
  // Du talon à l'avant-pied, puis à la pointe : le pivot glisse de l'un à l'autre (le pied roule) au lieu de sauter.
  const roll = smooth(pitch, TIP_FROM, TIP_FULL);
  const pivot =
    pitch < 0
      ? { along: -HEEL_BACK, down: body.ankleHeight }
      : { along: body.foot + (TOE_AHEAD - body.foot) * roll, down: body.ankleHeight - TOE_SPRING * roll };
  return {
    z: flat + pivot.along * (1 - cos) + pivot.down * sin,
    y: pivot.along * sin + pivot.down * cos,
    pitch,
  };
}

/** Courbe de Hermite de `a` à `b`, de pentes `ma` et `mb`, à `u` (0 à 1). */
const hermite = (u: number, a: number, ma: number, b: number, mb: number) => {
  const u2 = u * u;
  const u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * ma + (3 * u2 - 2 * u3) * b + (u3 - u2) * mb;
};

/** Bosse du retour de la jambe : nulle et plate aux deux bouts, 1 à son sommet (aux deux cinquièmes). */
const bump = (u: number) => (u * u * (1 - u) ** 3) / 0.03456;

/**
 * Une coordonnée de la cheville en l'air : courbe lisse du décollage (`a`, pente `ma`) à la pose (`b`, pente `mb`) par
 * les points de `path`, où sa pente va du point précédent au suivant.
 */
function along(u: number, path: readonly FootPoint[] | undefined, key: 'z' | 'y', a: number, ma: number, b: number, mb: number) {
  if (!path?.length) return hermite(u, a, ma, b, mb);
  const us = [0, ...path.map((p) => p.u), 1];
  const vs = [a, ...path.map((p) => p[key]), b];
  const last = us.length - 1;
  const m = (i: number) => (i === 0 ? ma : i === last ? mb : (vs[i + 1]! - vs[i - 1]!) / (us[i + 1]! - us[i - 1]!));
  let i = 0;
  while (i < last - 1 && u > us[i + 1]!) i++;
  const h = us[i + 1]! - us[i]!;
  return hermite((u - us[i]!) / h, vs[i]!, m(i) * h, vs[i + 1]!, m(i + 1) * h);
}

/** Pointe que le pied tend encore juste après avoir quitté le sol, en radians. */
const FLICK = 6 * DEG;

/** De combien le tibia penche (genou en avant de la cheville), en radians, pour une cheville à `ankle` sous la hanche à `hipY`. */
function shinTilt(ankle: { z: number; y: number }, hipY: number, body: Body) {
  const d = clamp(Math.hypot(ankle.z, hipY - ankle.y), Math.abs(body.thigh - body.shin) + 1e-6, body.thigh + body.shin);
  const atAnkle = Math.acos(clamp((body.shin ** 2 + d * d - body.thigh ** 2) / (2 * body.shin * d), -1, 1));
  return atAnkle - Math.atan2(ankle.z, hipY - ankle.y);
}

/**
 * Pointe du pied en l'air, à la part `u` du retour : le pied est porté par le tibia, et la cheville passe en douceur de
 * son angle au décollage (pointe tendue) à celui de la pose.
 */
function carried(u: number, g: GaitShape, body: Body, ankle: { z: number; y: number }, from: Foot, to: Foot) {
  const phase = g.stance + u * (1 - g.stance);
  const off = from.pitch - shinTilt(from, hipHeightAt(g.stance, g), body);
  const on = to.pitch - shinTilt(to, hipHeightAt(0, g), body);
  const flick = (FLICK * u * (1 - u) ** 3) / 0.10546875;
  return shinTilt(ankle, hipHeightAt(phase, g), body) + off + (on - off) * smooth(u, 0, 0.7) + flick;
}

/** Où est la cheville d'une jambe, et comment le pied penche (pointe vers le bas, en radians), à la phase `psi` de cette jambe. */
export function footAt(psi: number, g: GaitShape, body: Body = DEFAULT_BODY): Foot {
  const p = ((psi % 1) + 1) % 1;
  if (p < g.stance || g.stance >= 1) return planted(p / g.stance, g, body);
  // En l'air : de là où il a quitté le sol à là où il se pose, en gardant à chaque bout la vitesse qu'il a au sol.
  const swing = 1 - g.stance;
  const u = (p - g.stance) / swing;
  const e = 1e-5;
  const from = planted(1, g, body);
  const to = planted(0, g, body);
  const before = planted(1 - e, g, body);
  const after = planted(e, g, body);
  const slope = (a: number, b: number) => ((b - a) / e) * (swing / g.stance);
  const follow = g.follow ?? 1;
  const out = { z: follow * slope(before.z, from.z), y: follow * slope(before.y, from.y) };
  const back = { z: follow * slope(to.z, after.z), y: follow * slope(to.y, after.y) };
  const z = along(u, g.path, 'z', from.z, out.z, to.z, back.z);
  const y = along(u, g.path, 'y', from.y, out.y, to.y, back.y) + g.lift * bump(u);
  // En courant le tibia bascule jusqu'à l'horizontale quand le talon remonte : le pied le suit.
  const pitch = g.path ? carried(u, g, body, { z, y }, from, to) : from.pitch + (to.pitch - from.pitch) * smooth(u, 0, 0.8);
  return { z, y, pitch };
}

/** Hauteur des hanches : deux oscillations par foulée, calées sur le milieu de chaque appui. */
export const hipHeightAt = (phase: number, g: GaitShape) => g.hipHeight - g.bounce * Math.cos(4 * Math.PI * (phase - g.stance / 2));

/**
 * Pose complète du coureur à la phase `phase` (0 à 1, pied gauche posé à 0) avec l'allure `g`. Les jambes se plient par
 * cinématique inverse entre la hanche et la cheville ; un pied hors de portée tend la jambe.
 */
export function solveStridePose(phase: number, g: GaitShape, body: Body = DEFAULT_BODY): Pose {
  const cycle = 2 * Math.PI * phase;
  // La jambe gauche est devant à la phase 0 : sa hanche avance avec elle, les épaules à l'inverse.
  const yaw = -g.twist * Math.cos(cycle);
  // Le bassin s'abaisse du côté de la jambe qui revient, d'un pas sur l'autre.
  const roll = 0.4 * g.twist * Math.sin(cycle);
  // Au milieu de l'appui gauche (x positif), le bassin est au-dessus de ce pied.
  const root = v3(g.sway * Math.cos(2 * Math.PI * (phase - g.stance / 2)), hipHeightAt(phase, g), 0);
  // Deux fois par foulée : 1 au milieu de chaque appui, -1 entre deux.
  const stancing = Math.cos(4 * Math.PI * (phase - g.stance / 2));
  const upright = Math.PI / 2 - g.lean - (g.nod ?? 0) * Math.cos(4 * Math.PI * (phase - 0.8 * g.stance));
  const lumbar = offset(root, [dirAt(upright + 2 * DEG), body.pelvis]);
  const thorax = offset(lumbar, [dirAt(upright), body.spine]);
  const neckBase = offset(thorax, [dirAt(upright - 3 * DEG), body.chest]);
  const neckDir = dirAt(upright + 4 * DEG);
  const headBase = offset(neckBase, [neckDir, body.neck]);
  // La tête se redresse : le regard reste à l'horizontale.
  const headTop = offset(headBase, [dirAt(88 * DEG), body.head]);
  const pelvis = aimBasis(sub(lumbar, root), leftTurned(yaw, roll));
  // Les épaules tournent à l'opposé du bassin ; le bas du dos fait la moitié du chemin.
  const chestYaw = g.shoulderTurn === undefined ? -yaw * 0.6 : g.shoulderTurn * Math.cos(cycle);
  const chestRoll = g.shoulderTilt === undefined ? -roll * 0.5 : -g.shoulderTilt * Math.sin(cycle);
  const spine = aimBasis(sub(thorax, lumbar), leftTurned(g.shoulderTurn === undefined ? yaw * 0.3 : (yaw + chestYaw) / 2));
  const chest = aimBasis(sub(neckBase, thorax), leftTurned(chestYaw, chestRoll));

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

    // Bras : il avance quand la jambe opposée avance, son épaule avec lui. En course le coude s'écarte en partant
    // derrière, la main rentre un peu en passant devant, et le balancier suit à moitié la rotation des épaules.
    const forward = -side * Math.cos(cycle);
    const sh = offset(
      neckBase,
      [chest.x, side * body.shoulderHalfWidth],
      [chest.y, -body.shoulderDrop - (g.shrug ?? 0) * stancing],
      [chest.z, (g.shoulderReach ?? 0) * forward],
    );
    const swing = g.armBias + g.armSwing * forward;
    const bend = g.elbow + g.elbowSwing * Math.max(0, forward);
    const abduct = Math.tan(g.armAbduct ?? 0) + Math.tan(g.armFlare ?? 0) * Math.max(0, -forward);
    const inward = g.foreIn === undefined ? 0.18 : (g.foreIn * (1 + forward)) / 2;
    const armYaw = g.shoulderTurn === undefined ? 0 : chestYaw / 2;
    /** Une direction du plan de marche (`out` : vers l'extérieur du bras), tournée avec les épaules. */
    const armDir = (out: number, y: number, z: number) =>
      normalize(v3(side * out * Math.cos(armYaw) + z * Math.sin(armYaw), y, z * Math.cos(armYaw) - side * out * Math.sin(armYaw)));
    const upperDir = armDir(0.06 + abduct, -Math.cos(swing), Math.sin(swing));
    const elbow = offset(sh, [upperDir, body.upperArm]);
    const foreDir = armDir(abduct - inward * Math.sin(bend), -Math.cos(swing + bend), Math.sin(swing + bend));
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

/** De combien l'épaule a quitté sa place sur le buste, dans le repère du buste (x : gauche, y : haut, z : avant), en m. */
export function shoulderShift(pose: Pose, s: 'l' | 'r', body: Body = DEFAULT_BODY): V3 {
  const { chest } = pose.bases;
  const rest = offset(pose.joints.neckBase, [chest.x, (s === 'l' ? 1 : -1) * body.shoulderHalfWidth], [chest.y, -body.shoulderDrop]);
  const d = sub(pose.joints[`shoulder_${s}`], rest);
  return v3(dot(d, chest.x), dot(d, chest.y), dot(d, chest.z));
}

/** Debout et immobile : les deux pieds à plat sous les hanches. */
const still = (body: Body): GaitShape => ({ ...WALK_SHAPE, stance: 1, reach: 0.01, push: -0.01, strike: 0, toeOff: 0, bounce: 0, sway: 0, lean: 2 * DEG, armSwing: 0, armBias: 0, elbowSwing: 0, twist: 0, hipHeight: body.thigh + body.shin + body.ankleHeight - 0.012 });

/** Debout, à l'arrêt : jambes droites, pieds à plat sous les hanches, bras le long du corps. */
export function solveStandPose(body: Body = DEFAULT_BODY): Pose {
  return solveStridePose(0.25, { ...still(body), elbow: 18 * DEG, armBias: 2 * DEG, armAbduct: 4.5 * DEG }, body);
}

/**
 * Pose de liaison du modèle du coureur (`runner.glb`) : debout, bras écartés en A. Bras et tronc restent séparés,
 * sinon la surface du modèle les soude, et un bras qui balance tirerait une toile jusqu'à la hanche.
 */
export function solveBindPose(body: Body = DEFAULT_BODY): Pose {
  return solveStridePose(0.25, { ...still(body), elbow: 15 * DEG, armAbduct: 38 * DEG }, body);
}

/** La longueur d'un os dans la pose : sert aux tests (les os ne s'étirent pas). */
export const boneLength = (pose: Pose, from: Joint, to: Joint) => {
  const d = sub(pose.joints[to], pose.joints[from]);
  return Math.hypot(d.x, d.y, d.z);
};
