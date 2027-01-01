import { tr } from '../../shared/i18n/tr';
import { Emitter } from './emitter';
import type { Measurement } from './types';

/** Pas de calcul de la bande, en s. */
const STEP_S = 0.25;

/** Tapis virtuel : développer et tester la course sans matériel. La bande rejoint la vitesse demandée en quelques secondes. */
export class SimulatedTreadmill extends Emitter {
  name = tr('Tapis simulé');
  /** Comme un tapis qui mesure son inclinaison sans accepter de consigne. */
  readonly capabilities = { incline: true, inclineControl: false };
  private timer?: ReturnType<typeof setInterval>;
  private target = 10;
  private speed = 0;
  private incline = 0;
  private distance = 0;
  private lastMs = 0;

  constructor(private readonly now: () => number = () => performance.now()) {
    super();
  }

  async connect(): Promise<void> {
    this.emit('state', 'connecting');
    this.lastMs = this.now();
    this.timer = setInterval(() => this.tick(), 250);
    this.emit('state', 'connected', this.name);
  }

  async disconnect(): Promise<void> {
    clearInterval(this.timer);
    this.timer = undefined;
    this.emit('state', 'disconnected');
  }

  /** Vitesse de la bande demandée, en km/h, bornée de 0 à 25. */
  setSpeed(kmh: number): void {
    this.target = Math.min(25, Math.max(0, kmh));
  }

  setIncline(pct: number): void {
    this.incline = Math.min(15, Math.max(-3, pct));
  }

  /**
   * La bande suit le temps réellement écoulé, comme un vrai tapis : une page occupée (la vue 3D sans carte graphique, en
   * intégration continue) ne sert la minuterie que de loin en loin, et une bande avancée d'un pas fixe restait des
   * dizaines de secondes sans atteindre sa vitesse.
   */
  private tick() {
    const now = this.now();
    for (let left = (now - this.lastMs) / 1000; left > 1e-9; left -= STEP_S) this.advance(Math.min(STEP_S, left));
    this.lastMs = now;
    const m: Measurement = {
      t: now,
      speedKmh: Math.round(this.speed * 100) / 100,
      distanceM: Math.round(this.distance),
      inclinePct: this.incline,
    };
    this.emit('measurement', m);
  }

  private advance(dtS: number) {
    // Une bande change d'allure d'environ 1 km/h par seconde.
    this.speed += Math.max(-dtS, Math.min(dtS, this.target - this.speed));
    this.distance += (this.speed / 3.6) * dtS;
  }
}
