import type { Ground } from './ground';

/** Ce que le joueur fait entendre, en grandeurs de 0 à 1, en vitesses de lecture et en hertz : la couche audio n'a plus qu'à le jouer. */
export interface RideMix {
  /** Le pédalage : niveau, vitesse à laquelle il défile, et poussées par seconde (deux par tour de pédalier). */
  pedal: number;
  pedalRate: number;
  strokeHz: number;
  /** La roue libre, jambes arrêtées et vélo lancé : niveau, et vitesse à laquelle elle défile. */
  freewheel: number;
  freewheelRate: number;
  /** Le pneu sur la route, dès que le vélo roule : niveau, et vitesse à laquelle il défile. */
  tyre: number;
  tyreRate: number;
  /** Les pavés ; `rollRate` : vitesse à laquelle ils défilent (1 à 8 m/s). */
  cobbles: number;
  rollRate: number;
}

export interface RideSoundState {
  speedMs: number;
  /** Les jambes, telles que le capteur les dit ; absent : pas de capteur de cadence. */
  cadenceRpm?: number;
  powerW?: number;
  ground: Ground;
  /** Course à pied : ni pédales ni pneu. */
  onFoot?: boolean;
}

/** Vitesse où les pavés sont à leur plein, en m/s (50 km/h). */
const COBBLES_FULL_MS = 14;
/** Sans capteur de cadence, les watts disent qu'il pédale, à cette cadence ; en dessous de `TURNING_RPM`, les jambes sont arrêtées. */
const GUESSED_RPM = 80;
const TURNING_RPM = 15;
/** La cadence où l'enregistrement défile à sa vitesse, et celle au-delà de laquelle il ne monte plus. */
const NATURAL_RPM = 85;
const MAX_RPM = 180;
/** La roue libre : muette au pas, pleine et à sa vitesse à 8 m/s (29 km/h). */
const ROLLING_MS = 1;
const FREEWHEEL_MS = 8;
/** Le pneu : muet au pas, plein et à sa vitesse à 30 km/h. */
const TYRE_FULL_MS = 30 / 3.6;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const clamp01 = (v: number) => clamp(v, 0, 1);

/** La cadence des jambes, en tr/min : 0 quand elles sont arrêtées. La cadence mesurée prime sur les watts, qui traînent. */
function legs(s: RideSoundState): number {
  const rpm = s.cadenceRpm ?? ((s.powerW ?? 0) > 0 ? GUESSED_RPM : 0);
  return Number.isFinite(rpm) && rpm >= TURNING_RPM ? Math.min(MAX_RPM, rpm) : 0;
}

/** Ce qu'on entend de soi. Le pédalage suit les jambes ; le pneu, la roue libre et les pavés la vitesse. En cabine ou à pied : rien. */
export function rideMix(s: RideSoundState): RideMix {
  const riding = s.ground !== 'cabin' && !s.onFoot;
  const v = riding && Number.isFinite(s.speedMs) ? Math.max(0, s.speedMs) : 0;
  const rpm = riding ? legs(s) : 0;
  return {
    pedal: rpm ? 0.7 + 0.3 * clamp01(rpm / 90) : 0,
    pedalRate: clamp(0.5 + (0.5 * rpm) / NATURAL_RPM, 0.7, 1.4),
    strokeHz: rpm / 30,
    freewheel: !rpm && v >= ROLLING_MS ? Math.sqrt(clamp01(v / FREEWHEEL_MS)) : 0,
    freewheelRate: clamp(v / FREEWHEEL_MS, 0.6, 1.4),
    tyre: v >= ROLLING_MS ? Math.sqrt(clamp01(v / TYRE_FULL_MS)) : 0,
    tyreRate: clamp(v / TYRE_FULL_MS, 0.7, 1.3),
    cobbles: s.ground === 'cobbles' ? Math.sqrt(clamp01(v / COBBLES_FULL_MS)) : 0,
    rollRate: clamp(v / 8, 0.1, 2.5),
  };
}
