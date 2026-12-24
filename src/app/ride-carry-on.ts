import { TypedEmitter } from '../shared/util/typed-emitter';
import { RESUME_S } from './ride-export';

export interface RideCarryOnDeps {
  /** Le sportif pédale (ou court) en ce moment. */
  pedaling(): boolean;
}

/**
 * Le récapitulatif est ouvert et la sortie roule encore derrière : qui continue de pédaler `RESUME_S` secondes d'affilée
 * continue sa sortie (docs/design/recap.md). Compte et signale ; l'écran (ui/recap/recap.ts) l'annonce et se ferme.
 *
 * Événements : `countdown` avec les secondes restantes (`undefined` : plus de décompte), puis `carried`, une fois.
 */
export class RideCarryOn extends TypedEmitter<{ countdown: [secondsLeft: number | undefined]; carried: [] }> {
  private timer: ReturnType<typeof setInterval> | undefined;
  private left: number | undefined;
  private held = false;

  constructor(private readonly deps: RideCarryOnDeps) {
    super();
  }

  /** Le récapitulatif vient de s'ouvrir : le décompte part tout de suite si l'on pédale. */
  watch(): void {
    this.stop();
    this.timer = setInterval(() => this.tick(), 1000);
    this.tick();
  }

  /** Le cycliste se sert du récapitulatif : il ne se fermera pas tout seul avant qu'on se soit arrêté. */
  hold(): void {
    if (this.timer === undefined) return;
    this.held = true;
    this.publish(undefined);
  }

  stop(): void {
    clearInterval(this.timer);
    this.timer = undefined;
    this.held = false;
    this.publish(undefined);
  }

  private tick(): void {
    if (!this.deps.pedaling()) {
      this.held = false;
      this.publish(undefined);
      return;
    }
    if (this.held) return;
    const left = this.left === undefined ? RESUME_S : this.left - 1;
    if (left > 0) return this.publish(left);
    this.stop();
    this.emit('carried');
  }

  private publish(left: number | undefined): void {
    if (left === this.left) return;
    this.left = left;
    this.emit('countdown', left);
  }
}
