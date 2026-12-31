import { tr } from '../../shared/i18n/tr';
import { Emitter } from './emitter';

/** Part de la jambe gauche que le capteur simulé mesure face au trainer simulé. */
const LEFT_SHARE = 0.48;
/** Le temps de dire ce qu'il mesure et de l'étalonner avant le premier coup de pédale ; le zéro fait, il repart vite. */
const REST_MS = 45_000;
const AFTER_ZERO_MS = 2000;

/**
 * Capteur de puissance virtuel (développement, aperçus de branche, e2e) : un capteur de la manivelle gauche, qui affiche
 * le double de sa jambe et suit le trainer. Au repos les premières secondes, le temps de l'étalonner.
 */
export class SimulatedPowerMeter extends Emitter {
  readonly name = tr('Capteur simulé');
  readonly location = 'left' as const;
  readonly canZero = true;
  private timer?: ReturnType<typeof setInterval>;
  private pedalsAt = 0;

  constructor(private readonly trainerW: () => number) {
    super();
  }

  async connect(): Promise<void> {
    clearInterval(this.timer);
    this.pedalsAt = performance.now() + REST_MS;
    this.timer = setInterval(() => {
      const t = performance.now();
      const powerW = t < this.pedalsAt ? 0 : Math.round((2 * LEFT_SHARE * this.trainerW()) / 0.975);
      this.emit('measurement', { t, powerW });
    }, 1000);
    this.emit('state', 'connected', this.name);
  }

  async zero(): Promise<number> {
    await new Promise((r) => setTimeout(r, 500));
    this.pedalsAt = performance.now() + AFTER_ZERO_MS;
    return 3;
  }

  async disconnect(): Promise<void> {
    clearInterval(this.timer);
    this.emit('state', 'disconnected');
  }
}
