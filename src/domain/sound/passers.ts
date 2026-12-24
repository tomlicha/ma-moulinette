/**
 * Les coureurs qu'on entend autour de soi. La plupart des cyclistes écoutent déjà quelque chose : un bruit constant ne leur
 * dit rien, un coureur qui arrive si. Celui dont l'écart change passe donc devant celui qui roule à côté.
 */

/** Un autre coureur, vu du joueur. */
export interface HeardRider {
  slot: number;
  /** Devant (positif) ou derrière, et à gauche (positif) ou à droite, en m. */
  aheadM: number;
  leftM: number;
  speedMs: number;
  /** Vitesse à laquelle il avance par rapport au joueur, en m/s : positive s'il remonte vers l'avant. */
  relativeMs: number;
}

/** Une voix : le coureur qu'elle suit, son niveau (0 à 1), sa place (−1 à gauche, 1 à droite), sa clarté (0 à 1). */
export interface PasserVoice {
  slot: number;
  level: number;
  pan: number;
  clarity: number;
  speedMs: number;
}

export const VOICES = 3;
/** Au-delà, on n'entend plus un vélo, en m. */
export const HEARING_M = 25;
/** Distance où son niveau est tombé de moitié, en m. */
const HALF_M = 7;
/** Part de son niveau que garde un coureur qui reste à la même place, et écart de vitesse où il l'a en entier, en m/s. */
const STEADY = 0.2;
const CLEAR_MS = 1.5;
/** Une voix ne change de coureur que pour un autre nettement plus présent : sinon elle sauterait de l'un à l'autre. */
const TAKEOVER = 1.4;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Ce coureur, tel qu'on l'entend ; `undefined` : trop loin, arrêté, ou position absurde. */
export function voiceOf(r: HeardRider): PasserVoice | undefined {
  const distance = Math.hypot(r.aheadM, r.leftM);
  if (!(distance < HEARING_M) || !(r.speedMs > 0.5) || !Number.isFinite(r.relativeMs)) return undefined;
  const near = (1 / (1 + (distance / HALF_M) ** 2)) * (1 - (distance / HEARING_M) ** 2);
  const change = STEADY + (1 - STEADY) * clamp01(Math.abs(r.relativeMs) / CLEAR_MS);
  return {
    slot: r.slot,
    level: near * change * Math.sqrt(clamp01(r.speedMs / 11)),
    pan: Math.min(0.9, Math.max(-0.9, -r.leftM / Math.hypot(r.aheadM, r.leftM, 0.6))),
    clarity: 0.7 + 0.3 * Math.min(1, Math.max(-1, r.aheadM / 4)), // derrière soi, plus sourd
    speedMs: r.speedMs,
  };
}

/** Répartit les coureurs entendus sur `VOICES` voix. Chaque voix garde son coureur tant qu'il s'entend. */
export class Passers {
  private held: (number | undefined)[] = Array.from({ length: VOICES }, () => undefined);

  update(riders: readonly HeardRider[]): (PasserVoice | undefined)[] {
    const heard = new Map<number, PasserVoice>();
    for (const r of riders) {
      const v = voiceOf(r);
      if (v) heard.set(r.slot, v);
    }
    this.held = this.held.map((slot) => (slot !== undefined && heard.has(slot) ? slot : undefined));
    const waiting = [...heard.values()].filter((v) => !this.held.includes(v.slot)).sort((a, b) => b.level - a.level);
    for (const v of waiting) {
      const free = this.held.indexOf(undefined);
      if (free >= 0) {
        this.held[free] = v.slot;
        continue;
      }
      const levels = this.held.map((slot) => heard.get(slot!)!.level);
      const weakest = levels.indexOf(Math.min(...levels));
      if (v.level <= levels[weakest]! * TAKEOVER) break; // les suivants sont plus faibles encore
      this.held[weakest] = v.slot;
    }
    return this.held.map((slot) => (slot === undefined ? undefined : heard.get(slot)));
  }

  reset(): void {
    this.held.fill(undefined);
  }
}
