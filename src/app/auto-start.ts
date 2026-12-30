import type { RideSession } from './ride-session';
import type { TrainerController } from './trainer-controller';
import type { WorkoutSession } from './workout-session';

export interface AutoStartDeps {
  rideSession: Pick<RideSession, 'active'>;
  workoutSession: Pick<WorkoutSession, 'running' | 'workout'>;
  trainer: Pick<TrainerController, 'connected'>;
  /** L'écran Sortie est ouvert : le démarrage automatique n'y a lieu qu'ici. */
  rideScreenOpen: () => boolean;
  /** Quelque chose empêche de démarrer la séance choisie (pas de trainer, pas d'ERG) : on roule alors sans elle. */
  workoutBlocked: () => boolean;
  startWorkout: () => void;
  startRide: () => void;
  log: (message: string) => void;
}

/**
 * Démarrage au premier coup de pédale : sur l'écran Sortie, tant que rien n'a été lancé à la main, la première puissance
 * ou cadence reçue démarre la séance chargée (et la sortie qui la porte), ou la sortie libre s'il n'y en a pas.
 *
 * Armé en arrivant sur l'écran ou en choisissant une séance ; désarmé dès qu'une sortie ou une séance démarre, et quand
 * la sortie s'arrête, donc un arrêt volontaire n'est pas défait par le pédalage qui continue.
 */
/** Une mesure du trainer est-elle un coup de pédale ? (Aussi ce qu'attend le départ du garage, composition/departure-kit.ts.) */
export const isStroke = (m: { powerW?: number; cadenceRpm?: number }) => (m.powerW ?? 0) > 0 || (m.cadenceRpm ?? 0) > 0;

const diag = (...a: unknown[]) => (globalThis as { __diag?: (...a: unknown[]) => void }).__diag?.(...a);

export class AutoStart {
  private armed = false;

  constructor(private readonly d: AutoStartDeps) {}

  /** Ne s'arme que si rien ne tourne : revenir sur l'écran en pleine sortie ne doit pas lancer une séance. */
  arm(): void {
    diag('arm', this.d.rideSession.active, this.d.workoutSession.running);
    if (!this.d.rideSession.active && !this.d.workoutSession.running) this.armed = true;
  }

  /** Séance choisie à la main : elle part au prochain coup de pédale sur l'écran Sortie, même si une sortie libre roule déjà. */
  armChoice(): void {
    diag('armChoice');
    this.armed = !this.d.workoutSession.running;
  }

  disarm(): void {
    diag('disarm');
    this.armed = false;
  }

  /** La séance qui partira au premier coup de pédale ; `waiting` : le départ du garage l'attend sur la route. */
  pending(waiting = false) {
    const { rideSession, workoutSession } = this.d;
    if (!(this.armed || waiting) || rideSession.active || workoutSession.running || this.d.workoutBlocked()) return undefined;
    return workoutSession.workout;
  }

  get isArmed(): boolean {
    return this.armed;
  }

  /** « Rouler » au coup de pédale : lance la séance choisie si elle peut l'être ; `false` : à l'appelant de lancer la sortie. */
  startChosen(): boolean {
    const { workoutSession } = this.d;
    if (!workoutSession.workout || workoutSession.running || this.d.workoutBlocked()) return false;
    this.d.startWorkout();
    return true;
  }

  /** À appeler à chaque mesure reçue du trainer. */
  onMeasurement(m: { powerW?: number; cadenceRpm?: number }): void {
    const { rideSession, workoutSession, trainer, log } = this.d;
    if (!this.armed || workoutSession.running || !this.d.rideScreenOpen()) return;
    if (!isStroke(m)) return;
    if (workoutSession.workout && !this.d.workoutBlocked()) {
      log('premier coup de pédale : démarrage de la séance');
      this.d.startWorkout();
    } else if (!rideSession.active && trainer.connected) {
      log('premier coup de pédale : démarrage de la sortie');
      this.d.startRide();
    }
  }
}
