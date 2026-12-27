import type { RidePacing } from '../domain/group/group-pace';
import type { Workout } from '../domain/workout/model';
import type { GroupPlan, GroupSession } from './group-session';
import type { RideSession } from './ride-session';
import type { WorkoutSession } from './workout-session';

export interface GroupDepartureDeps {
  trainerConnected(): boolean;
  runActive(): boolean;
  workout: Pick<WorkoutSession, 'running' | 'workout' | 'stop' | 'select' | 'start'>;
  ride: Pick<RideSession, 'active' | 'start' | 'switchToGroup' | 'joinCourse'>;
  stopFollowing(): void;
  massKg(): number;
  /** Distance déjà enregistrée d'une sortie arrêtée et pas encore partie, en m. */
  carriedM(): number;
  /** Le rythme du groupe, que la sortie suivra. */
  pace(plan: GroupPlan): RidePacing;
  /** L'horloge de la séance : secondes depuis le départ du groupe. */
  elapsedS(): number;
  /** Ferme le panneau, ouvre la Sortie, pose les choix de route du groupe. */
  enterRide(): void;
}

/**
 * La bascule à l'heure du départ (docs/superpowers/specs/2026-12-23-lancement-groupe-design.md) : ce qu'on faisait en
 * attendant (échauffement libre, suivi d'un coureur, séance solo, ou rien) laisse place à la séance du groupe, au départ de
 * son parcours, sans que l'enregistrement recule.
 */
export class GroupDeparture {
  private busy = false;

  constructor(private readonly deps: GroupDepartureDeps) {}

  /** Vrai pendant `depart()` : les arrêts qu'il provoque ne font pas quitter le groupe. */
  get departing(): boolean {
    return this.busy;
  }

  /**
   * Une sortie s'arrête ou une séance finit. Une séance de groupe partie est alors finie pour nous : on quitte. Avant le
   * départ, ce n'était que l'échauffement, on garde son groupe ; les arrêts que la bascule provoque ne comptent pas.
   */
  leaveIfOver(group: Pick<GroupSession, 'running' | 'leave'>): void {
    if (group.running && !this.busy) group.leave('manual');
  }

  /**
   * C'est l'heure d'une balade, à `atM` du départ (arrivé en retard : là où est le groupe). Pas de séance ni de rythme :
   * la sortie, libre, repart sur le parcours. En échec, rien ne bouge (comme `depart`).
   */
  departBalade(plan: GroupPlan, atM: number): { ok: true } | { ok: false; reason: 'missed' | 'run' } {
    const { workout, ride } = this.deps;
    if (this.deps.runActive()) return { ok: false, reason: 'run' };
    if (!this.deps.trainerConnected()) return { ok: false, reason: 'missed' };
    this.busy = true;
    try {
      this.deps.stopFollowing();
      if (workout.running) workout.stop('départ du groupe');
      this.deps.enterRide();
      if (ride.active) ride.joinCourse(plan.courseId, this.deps.massKg(), atM);
      else ride.start(this.deps.massKg(), plan.courseId, undefined, undefined, this.deps.carriedM(), atM);
      return { ok: true };
    } finally {
      this.busy = false;
    }
  }

  /**
   * C'est l'heure. `before` : la séance choisie avant le départ (séance solo en cours comprise), à remettre après le groupe.
   * `over` : la séance du groupe était déjà finie (arrivée en sursis, onglet endormi) ; elle s'est terminée dans le départ
   * même, sans que la composition l'entende : à elle de quitter le groupe.
   * En échec, rien ne bouge : une course à pied en cours (`run`), ou pas de home trainer (`missed`).
   */
  depart(plan: GroupPlan): { ok: true; before: Workout | undefined; over: boolean } | { ok: false; reason: 'missed' | 'run' } {
    const { workout, ride } = this.deps;
    if (this.deps.runActive()) return { ok: false, reason: 'run' };
    if (!this.deps.trainerConnected()) return { ok: false, reason: 'missed' };
    this.busy = true;
    try {
      const before = workout.workout;
      this.deps.stopFollowing();
      if (workout.running) workout.stop('départ du groupe');
      workout.select(plan.workout);
      // Avant la bascule : les choix de route du groupe doivent être posés quand le trajet se refait.
      this.deps.enterRide();
      const pace = this.deps.pace(plan);
      if (ride.active) ride.switchToGroup(plan.courseId, pace);
      else ride.start(this.deps.massKg(), plan.courseId, undefined, pace, this.deps.carriedM());
      workout.start(() => this.deps.elapsedS());
      return { ok: true, before, over: !workout.running };
    } finally {
      this.busy = false;
    }
  }
}
