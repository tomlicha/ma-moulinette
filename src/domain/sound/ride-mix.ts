import type { Ground } from './ground';

/** Ce que le joueur fait entendre, en grandeurs de 0 à 1 et en hertz : la couche audio n'a plus qu'à le jouer. */
export interface RideMix {
  /** Le chuintement du pneu : niveau et hauteur. */
  tyre: number;
  tyreHz: number;
  /** Le grain de la route, et les pavés ; `rollRate` : vitesse à laquelle ils défilent (1 à 8 m/s). */
  grain: number;
  cobbles: number;
  rollRate: number;
  /** L'air : niveau et hauteur. */
  air: number;
  airHz: number;
}

export interface RideSoundState {
  speedMs: number;
  /** Part de la traînée de l'air épargnée derrière un autre coureur (0 : seul). */
  draft: number;
  ground: Ground;
  /** Course à pied : pas de pneu. */
  onFoot?: boolean;
}

interface Tread {
  /** Niveau et hauteur du chuintement, par rapport à l'asphalte. */
  hiss: number;
  tone: number;
  grain: number;
  cobbles: number;
}

const TREADS: Record<Exclude<Ground, 'cabin'>, Tread> = {
  asphalt: { hiss: 1, tone: 1, grain: 0.35, cobbles: 0 },
  rough: { hiss: 1.15, tone: 0.85, grain: 0.8, cobbles: 0 },
  concrete: { hiss: 0.8, tone: 1.25, grain: 0.15, cobbles: 0 },
  cobbles: { hiss: 0.6, tone: 0.75, grain: 0.5, cobbles: 1 },
  snowy: { hiss: 0.9, tone: 0.6, grain: 0.6, cobbles: 0 }, // mouillée, salée : plus mate
  sky: { hiss: 0.55, tone: 1.6, grain: 0, cobbles: 0 },
};

/** Vitesse où le pneu est à son plein, et où l'air l'est, en m/s (50 et 65 km/h). */
const TYRE_FULL_MS = 14;
const AIR_FULL_MS = 18;
/** L'abri d'une roue enlève à l'air 1,6 fois ce qu'il enlève à la traînée : 35 % d'abri, moins de la moitié du bruit. */
const SHELTER = 1.6;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Ce qu'on entend de soi en roulant. À l'arrêt, ou avec une mesure absurde : rien. */
export function rideMix(s: RideSoundState): RideMix {
  const v = Number.isFinite(s.speedMs) ? Math.max(0, s.speedMs) : 0;
  const sheltered = s.ground === 'cabin'; // la cabine avance, pas le vélo
  const roll = sheltered || s.onFoot ? 0 : clamp01(v / TYRE_FULL_MS);
  const tread = TREADS[s.ground === 'cabin' ? 'asphalt' : s.ground];
  const level = roll ** 1.2;
  const blow = sheltered ? 0 : clamp01(v / AIR_FULL_MS);
  const draft = Number.isFinite(s.draft) ? clamp01(s.draft) : 0;
  return {
    tyre: clamp01((level * tread.hiss) / 1.15),
    tyreHz: (650 + 1150 * roll) * tread.tone,
    grain: level * tread.grain,
    cobbles: Math.sqrt(roll) * tread.cobbles,
    rollRate: Math.min(2.5, Math.max(0.1, v / 8)),
    air: blow ** 2 * clamp01(1 - SHELTER * draft),
    airHz: 220 + 520 * blow,
  };
}
