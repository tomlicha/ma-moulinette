import { tr } from '../../shared/i18n/tr';
/**
 * Sport d'une séance. Absent : vélo. En course à pied, les fractions (`kind: 'ftp'`) se lisent en part de la **vitesse
 * au seuil** (1,05 = 5 % plus vite que l'allure au seuil), comme les zones d'allure (domain/run/pace-zones.ts).
 */
export type Sport = 'ride' | 'run';

/** Cible d'un palier : fraction de FTP ou watts absolus, constante ou en rampe linéaire ; `targetRange` distingue une bande de consigne fixe ; `free` = pas de consigne. */
export type Target =
  | { kind: 'ftp'; from: number; to: number }
  | { kind: 'watts'; from: number; to: number }
  | { kind: 'free' };

export type StepKind = 'warmup' | 'steady' | 'ramp' | 'on' | 'off' | 'cooldown' | 'free' | 'max';

export interface WorkoutStep {
  kind: StepKind;
  durationS: number;
  target: Target;
  cadenceRpm?: number;
  /** Upper bound of a cadence target band; absent for a single cadence target. */
  cadenceRpmTo?: number;
  /** Final Surge Zone Index (1–6), resolved with the importing rider's FTP. */
  zoneIndex?: number;
  /** True when from/to are a target band, not a linear ramp. */
  targetRange?: boolean;
  /**
   * Course à pied : le palier se termine après cette distance, en m, et non au bout de `durationS`, qui n'est plus
   * qu'une estimation (la distance à l'allure visée) pour le profil, la durée totale et les décomptes.
   */
  distanceM?: number;
}

export interface WorkoutMessage {
  /** Instant d'apparition depuis le début de la séance, en s. */
  atS: number;
  text: string;
  durationS: number;
}

export interface Workout {
  name: string;
  /** Absent : vélo. */
  sport?: Sport;
  /** Une balade de groupe et non une séance (domain/group/balade.ts). */
  freeRide?: true;
  description?: string;
  steps: WorkoutStep[];
  messages: WorkoutMessage[];
  /** Avertissements de lecture (blocs inconnus ignorés, valeurs corrigées) : à montrer, pas bloquants. */
  warnings: string[];
}

export class WorkoutParseError extends Error {}

export const totalDurationS = (w: Workout) => w.steps.reduce((s, x) => s + x.durationS, 0);

/**
 * Watts visés à `t` secondes dans le palier, `undefined` si le palier est libre.
 * `intensity` multiplie la consigne (1 = séance telle quelle).
 */
export function targetWatts(step: WorkoutStep, t: number, ftpW: number, intensity = 1): number | undefined {
  const tg = step.target;
  if (tg.kind === 'free') return undefined;
  const k = step.durationS > 0 ? Math.min(1, Math.max(0, t / step.durationS)) : 0;
  const v = step.targetRange ? (tg.from + tg.to) / 2 : tg.from + (tg.to - tg.from) * k;
  return Math.round((tg.kind === 'ftp' ? v * ftpW : v) * intensity);
}

export const STEP_LABEL: Record<StepKind, string> = {
  warmup: tr('Échauffement'),
  steady: tr('Palier'),
  ramp: tr('Rampe'),
  on: tr('Effort'),
  off: tr('Récupération'),
  cooldown: tr('Retour au calme'),
  free: tr('Libre'),
  max: tr('Effort maximal'),
};
