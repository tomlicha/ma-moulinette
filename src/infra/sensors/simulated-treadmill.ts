import { Emitter } from './emitter';
import type { Measurement } from './types';

/** Tapis virtuel : développer et tester la course sans matériel. La bande rejoint la vitesse demandée en quelques secondes. */
export class SimulatedTreadmill extends Emitter {
  name = 'Tapis simulé';
  /** Comme un tapis qui mesure son inclinaison sans accepter de consigne. */
  readonly capabilities = { incline: true, inclineControl: false };
  private timer?: ReturnType<typeof setInterval>;
  private target = 10;
  private speed = 0;
  private incline = 0;
  private distance = 0;

  constructor(private readonly now: () => number = () => performance.now()) {
    super();
  }

  async connect(): Promise<void> {
    this.emit('state', 'connecting');
    this.timer = setInterval(() => this.tick(0.25), 250);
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

  private tick(dtS: number) {
    // Une bande change d'allure d'environ 1 km/h par seconde.
    this.speed += Math.max(-dtS, Math.min(dtS, this.target - this.speed));
    this.distance += (this.speed / 3.6) * dtS;
    const m: Measurement = {
      t: this.now(),
      speedKmh: Math.round(this.speed * 100) / 100,
      distanceM: Math.round(this.distance),
      inclinePct: this.incline,
    };
    this.emit('measurement', m);
  }
}
