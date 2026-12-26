import type { Ground } from './ground';

/** Ce que le joueur fait entendre, en grandeurs de 0 à 1 et en vitesses de lecture : la couche audio n'a plus qu'à le jouer. */
export interface RideMix {
  /** Le pédalage : niveau, et vitesse à laquelle il défile. */
  pedal: number;
  pedalRate: number;
  /** Les pavés ; `rollRate` : vitesse à laquelle ils défilent (1 à 8 m/s). */
  cobbles: number;
  rollRate: number;
}

export interface RideSoundState {
  speedMs: number;
  /** Il appuie sur les pédales : en roue libre, on n'entend plus pédaler. */
  pedalling: boolean;
  ground: Ground;
  /** Course à pied : ni pédales ni pneu. */
  onFoot?: boolean;
}

/** Vitesse où le pédalage est à son plein, et où les pavés le sont, en m/s (30 et 50 km/h). */
const PEDAL_FULL_MS = 30 / 3.6;
const COBBLES_FULL_MS = 14;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Ce qu'on entend de soi en roulant. À l'arrêt, en cabine, à pied, ou avec une mesure absurde : rien. */
export function rideMix(s: RideSoundState): RideMix {
  const v = Number.isFinite(s.speedMs) && s.ground !== 'cabin' && !s.onFoot ? Math.max(0, s.speedMs) : 0;
  const pace = clamp01(v / PEDAL_FULL_MS);
  return {
    pedal: s.pedalling ? pace ** 1.2 : 0,
    pedalRate: 0.75 + 0.25 * pace,
    cobbles: s.ground === 'cobbles' ? Math.sqrt(clamp01(v / COBBLES_FULL_MS)) : 0,
    rollRate: Math.min(2.5, Math.max(0.1, v / 8)),
  };
}
