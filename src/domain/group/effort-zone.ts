/**
 * La place d'un coureur dans le peloton selon son effort (docs/design/groupe.md) : devant, dedans ou derrière, d'après
 * l'écart entre ses watts et la consigne écrite de la séance. Calcul pur : chaque appareil le fait pour son coureur.
 */
import { targetWatts, type WorkoutStep } from '../workout/model';

export type PackZone = 'front' | 'pack' | 'back';

/** La moyenne porte sur ces secondes retenues ; les premières d'un bloc ne le sont pas, le temps que tout s'aligne. */
const WINDOW_S = 15;
const SETTLE_S = 5;
/** Une roue libre plus courte que cela ne compte pas, en s. */
const COAST_S = 3;
/** Sous cette puissance on est en roue libre : `IDLE_POWER_W` de follow.ts, recopié pour ne pas découper le lancement. */
const COAST_POWER_W = 5;
/** Parts de la consigne : on entre à une valeur, on ne sort qu'à une autre, pour ne pas aller et venir. */
const FRONT_IN = 1.03;
const FRONT_OUT = 1.01;
const BACK_IN = 0.95;
const BACK_OUT = 0.97;
const EPS = 1e-9;

/**
 * La consigne à laquelle se comparer, en W : la séance telle qu'écrite, sans l'intensité réglée. Dans une bande, on est à
 * la consigne tant qu'on y reste (`powerW`) ; sans consigne (libre, effort maximal), c'est la FTP.
 */
export function referenceW(step: WorkoutStep, stepElapsedS: number, ftpW: number, powerW: number): number {
  const t = step.target;
  if (step.targetRange && t.kind !== 'free') {
    const unit = t.kind === 'ftp' ? ftpW : 1;
    return Math.min(t.to * unit, Math.max(t.from * unit, powerW));
  }
  return targetWatts(step, stepElapsedS, ftpW) ?? ftpW;
}

interface Sample {
  dtS: number;
  powerJ: number;
  refJ: number;
}

export class EffortZone {
  private samples: Sample[] = [];
  private current: PackZone = 'pack';
  private coastS = 0;

  get zone(): PackZone {
    return this.current;
  }

  /** Ajoute `dtS` secondes à `powerW` watts face à `refW`, à `stepElapsedS` du début du bloc, et rend la place. */
  update(dtS: number, powerW: number, refW: number, stepElapsedS: number): PackZone {
    this.coastS = powerW <= COAST_POWER_W ? this.coastS + dtS : 0;
    const briefCoast = this.coastS > 0 && this.coastS <= COAST_S + EPS;
    if (briefCoast || stepElapsedS < SETTLE_S || refW <= 0 || dtS <= 0) return this.current;
    this.samples.push({ dtS, powerJ: powerW * dtS, refJ: refW * dtS });
    let total = this.samples.reduce((sum, s) => sum + s.dtS, 0);
    while (total - this.samples[0]!.dtS >= WINDOW_S - EPS) total -= this.samples.shift()!.dtS;
    if (total < WINDOW_S - EPS) return this.current;
    const ratio = this.samples.reduce((sum, s) => sum + s.powerJ, 0) / this.samples.reduce((sum, s) => sum + s.refJ, 0);
    const front = ratio >= (this.current === 'front' ? FRONT_OUT : FRONT_IN) - EPS;
    const back = ratio < (this.current === 'back' ? BACK_OUT : BACK_IN) - EPS;
    this.current = front ? 'front' : back ? 'back' : 'pack';
    return this.current;
  }

  reset(): void {
    this.coastS = 0;
    this.samples = [];
    this.current = 'pack';
  }
}
