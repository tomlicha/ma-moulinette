/**
 * Équilibre gauche/droite (docs/design/equilibre.md) : ce que dit un capteur de puissance, seul s'il mesure les deux
 * jambes, comparé au home trainer s'il n'en mesure qu'une.
 */

/** Ce que le capteur mesure : une jambe (il affiche alors le double), ou les deux. */
export type MeterSide = 'left' | 'right' | 'both';

/** Ce que le trainer mesure, après la chaîne, de la puissance donnée aux pédales. */
export const DRIVETRAIN_FACTOR = 0.975;

/** En deçà, on ne pédale pas vraiment : la part n'y veut rien dire. */
const MIN_LEG_W = 10;
const MIN_TOTAL_W = 30;

export interface BalanceSample {
  leftW: number;
  totalW: number;
}

export function sampleFrom(i: { side: MeterSide; meterW: number; trainerW?: number; meterLeftPct?: number; factor?: number }): BalanceSample | undefined {
  if (i.side === 'both') {
    if (i.meterLeftPct === undefined || i.meterW < MIN_TOTAL_W) return undefined;
    return { leftW: (i.meterW * i.meterLeftPct) / 100, totalW: i.meterW };
  }
  // La jambe mesurée, ramenée à ce que le trainer en voit.
  const leg = (i.meterW / 2) * (i.factor ?? DRIVETRAIN_FACTOR);
  if (i.trainerW === undefined || i.trainerW < MIN_TOTAL_W || leg < MIN_LEG_W) return undefined;
  return { leftW: i.side === 'left' ? leg : i.trainerW - leg, totalW: i.trainerW };
}

/** Au-delà de ce délai sans mesure, le coureur ne pédale plus : on ne montre plus rien. */
const FRESH_MS = 5000;
/** Hors de cet intervalle, le côté du capteur est mal réglé, pas la jambe fatiguée. */
const PLAUSIBLE = [20, 80] as const;

/** La part de la jambe gauche sur les dernières secondes de pédalage, pesée par la puissance. */
export class LegBalance {
  private samples: (BalanceSample & { t: number })[] = [];

  constructor(
    private readonly windowMs: number,
    private readonly minSamples: number,
  ) {}

  add(t: number, s: BalanceSample): void {
    this.samples.push({ t, ...s });
    this.drop(t);
  }

  clear(): void {
    this.samples = [];
  }

  leftPct(now: number): number | undefined {
    this.drop(now);
    const last = this.samples.at(-1);
    if (!last || now - last.t > FRESH_MS || this.samples.length < this.minSamples) return undefined;
    const total = this.samples.reduce((a, s) => a + s.totalW, 0);
    const pct = (this.samples.reduce((a, s) => a + s.leftW, 0) / total) * 100;
    return pct >= PLAUSIBLE[0] && pct <= PLAUSIBLE[1] ? pct : undefined;
  }

  private drop(now: number): void {
    while (this.samples.length && now - this.samples[0]!.t > this.windowMs) this.samples.shift();
  }
}
