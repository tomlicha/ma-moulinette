import { smoothstep, valueNoise } from './noise';

/**
 * Ce qui fait sentir la pente et l'effort dans la vue de poursuite. Tout est calculé ici, sans GPU : la vue ne fait
 * qu'appliquer ces valeurs (champ de vision, point visé, balancier du bassin).
 */

/** Champ de vision de base de la caméra de poursuite, en degrés. */
export const FOV_BASE = 58;
/** Pente à laquelle les effets atteignent leur maximum, en %. */
export const FEEL_GRADE_PCT = 10;
/** Distance du point visé devant le cycliste, en m. */
export const LOOK_AHEAD_M = 14;
/** Part de la montée du point visé que la caméra suit : 0 = regard horizontal, 1 = regard le long de la route. */
export const LOOK_FOLLOW = 0.15;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Champ de vision selon la pente et la vitesse, en degrés : il se resserre en montée (l'effort, la route qui se dresse),
 * s'élargit en descente et à grande vitesse (le décor défile).
 */
export function fovFor(gradePct: number, speedKmh: number): number {
  const g = clamp(gradePct, -FEEL_GRADE_PCT, FEEL_GRADE_PCT) / FEEL_GRADE_PCT;
  const rush = smoothstep(25, 60, speedKmh);
  return FOV_BASE - 5 * Math.max(0, g) + 5 * Math.max(0, -g) + 3 * rush;
}

/**
 * Hauteur du point visé, à l'image. La caméra regarde `LOOK_AHEAD_M` devant, à la hauteur du coureur plus une part
 * (`LOOK_FOLLOW`) de la montée de la route sur cette distance : en côte, la vue se redresse et l'horizon descend à
 * l'écran ; en descente, elle plonge.
 */
export function lookHeight(riderY: number, aheadRoadY: number, eyeAbove = 1.05): number {
  return riderY + eyeAbove + LOOK_FOLLOW * (aheadRoadY - riderY);
}

/** Caméra de poursuite : distance derrière le coureur et hauteur au-dessus de lui, en m. */
export const CHASE_BACK_M = 4.4;
export const CHASE_UP_M = 1.85;

/** Pose de la caméra de poursuite relative au coureur, à la première image de la sortie (le garage finit dessus). */
export interface ChaseStart {
  backM: number;
  upM: number;
  /** Inclinaison du regard, en radians (négative : il plonge). */
  pitchRad: number;
  fovDeg: number;
}

/** Où est la caméra de poursuite au départ, pour un coureur à `riderY` et la route `LOOK_AHEAD_M` devant à `aheadRoadY`. */
export function chaseStart(riderY: number, aheadRoadY: number): ChaseStart {
  const pitchRad = Math.atan2(lookHeight(riderY, aheadRoadY) - (riderY + CHASE_UP_M), CHASE_BACK_M + LOOK_AHEAD_M);
  return { backM: CHASE_BACK_M, upM: CHASE_UP_M, pitchRad, fovDeg: FOV_BASE };
}

/** Balancier d'un coureur dont on ne connaît pas l'effort. */
const SWAY_UNKNOWN = 0.75;
/** Part du balancier en pédalant sans forcer. */
const SWAY_EASY = 0.6;

/**
 * Ampleur du balancier du bassin sur la selle, de 0 (immobile) à 1 (plein) : nulle en roue libre, elle grandit avec la
 * puissance rapportée au FTP (de la moitié du FTP à 120 %).
 */
export function pelvisSway(cadenceRpm: number, powerW = 0, ftpW = 0): number {
  const pedalling = smoothstep(10, 45, cadenceRpm);
  const effort = ftpW > 0 ? SWAY_EASY + (1 - SWAY_EASY) * smoothstep(0.5, 1.2, powerW / ftpW) : SWAY_UNKNOWN;
  return pedalling * effort;
}

/** Part la plus faible de l’ampleur voulue, au creux de sa variation. */
const SWAY_LOW = 0.7;

/**
 * Part de l’ampleur voulue à l’instant `tS`, entre `SWAY_LOW` et 1 : deux ondes lentes qui ne retombent pas ensemble,
 * pour que deux coups de pédale ne se ressemblent pas tout à fait. `seed` décale les coureurs entre eux ; sans tirage au
 * sort, deux mesures de la même scène donnent la même image.
 */
export function swayVariation(tS: number, seed: number): number {
  const wave = 0.6 * Math.sin((2 * Math.PI * tS) / 5.3 + seed) + 0.4 * Math.sin((2 * Math.PI * tS) / 3.1 + 2.7 * seed);
  return SWAY_LOW + (1 - SWAY_LOW) * (0.5 + 0.5 * wave);
}

/** Part la plus faible de l’inclinaison du vélo et du mouvement du corps en danseuse, d’un coup de pédale à l’autre. */
export const DANCE_LEAN_LOW = 0.65;
export const DANCE_BODY_LOW = 0.75;

/**
 * Part de l’ampleur de la danseuse au coup de pédale `stroke` (compté en demi-tours), entre `low` et 1 : chaque coup a la
 * sienne, tirée de `seed`, et l’on passe en douceur de l’une à la suivante. Aux valeurs entières, au plus fort d’un coup,
 * c’est la sienne exactement. Sans tirage au sort, comme {@link swayVariation}.
 */
export function strokeVariation(stroke: number, seed: number, low: number): number {
  return low + (1 - low) * (0.5 + 0.5 * valueNoise(stroke, seed));
}

/** Pente à partir de laquelle on se met en danseuse, en %, et pente en dessous de laquelle on se rassoit. */
export const STAND_GRADE_ON = 7;
export const STAND_GRADE_OFF = 5;
/** Plage de cadence de la danseuse, en tr/min : on se lève en tirant sur un gros braquet, pas en moulinant. */
export const STAND_CADENCE_MIN = 25;
export const STAND_CADENCE_MAX = 75;
export const STAND_CADENCE_OFF = 65;
/** Durée pendant laquelle les conditions doivent tenir avant de changer de position, en s. */
export const STAND_HOLD_S = 2;

/** Puissance lissée à partir de laquelle on se lève pour sprinter, et en dessous de laquelle on se rassoit, en part du FTP. */
export const STAND_SPRINT_ON = 1.4;
export const STAND_SPRINT_OFF = 1.4;
/** Délai pour se lever sur un pic de puissance : un sprint est bref, il ne faut pas le manquer. */
export const STAND_SPRINT_HOLD_S = 0.5;
/** Lissage de la puissance, en s : un pic de quelques coups de pédale compte, le bruit de mesure non. */
export const STAND_POWER_SMOOTH_S = 1.5;

export interface StandingState {
  on: boolean;
  /** Temps cumulé où les conditions demandent de changer de position, en s. */
  held: number;
  /** Puissance lissée, en W. */
  powerW: number;
}

export const SEATED_STATE: StandingState = { on: false, held: 0, powerW: 0 };

/** Mesures dont on déduit la position. */
export interface StandingInput {
  gradePct: number;
  cadenceRpm: number;
  powerW: number;
  /** FTP du coureur, en W ; 0 si inconnu (alors seule la côte compte). */
  ftpW: number;
}

/**
 * Danseuse déduite des mesures, sur deux motifs, quelle que soit la pente pour le second :
 *  - la côte raide à cadence basse (gros braquet, on pousse de tout son poids) ;
 *  - le pic de puissance (sprint, relance), même sur le plat ou en descente.
 * Il se rassoit quand aucun des deux ne tient plus. Des délais évitent de se lever et de se rasseoir à chaque variation.
 */
export function standingStep(s: StandingState, m: StandingInput, dtS: number): StandingState {
  const powerW = s.powerW + (m.powerW - s.powerW) * (1 - Math.exp(-dtS / STAND_POWER_SMOOTH_S));
  const sprintOn = m.ftpW > 0 && powerW >= STAND_SPRINT_ON * m.ftpW && m.cadenceRpm >= STAND_CADENCE_MIN;
  const sprintStay = m.ftpW > 0 && powerW >= STAND_SPRINT_OFF * m.ftpW && m.cadenceRpm >= STAND_CADENCE_MIN * 0.4;
  const climbOn = m.gradePct >= STAND_GRADE_ON && m.cadenceRpm >= STAND_CADENCE_MIN && m.cadenceRpm <= STAND_CADENCE_MAX;
  const climbStay = m.gradePct >= STAND_GRADE_OFF && m.cadenceRpm <= STAND_CADENCE_OFF && m.cadenceRpm >= STAND_CADENCE_MIN * 0.4;
  const wantChange = s.on ? !(climbStay || sprintStay) : climbOn || sprintOn;
  const need = s.on || !sprintOn ? STAND_HOLD_S : STAND_SPRINT_HOLD_S;
  const held = wantChange ? s.held + dtS : 0;
  return held >= need ? { on: !s.on, held: 0, powerW } : { on: s.on, held, powerW };
}
