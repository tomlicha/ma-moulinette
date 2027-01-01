import type { RideEntry } from '../domain/progress/ride-entry';
import { RideTally, type TallySecond } from '../domain/progress/ride-tally';
import type { Workout } from '../domain/workout/model';
import { localDay } from '../domain/workout/plan-return';

/** En dessous, ce n'est pas une sortie : un essai du trainer, un départ par erreur. */
export const MIN_PEDALING_S = 30;
/** La sortie en cours est écrite au carnet à ce rythme : une page fermée ne perd que la fin. */
export const SAVE_EVERY_S = 30;
/** À ce rythme, elle est montrée telle qu'elle est en mémoire, sans rien écrire : le niveau suit en roulant. */
export const LIVE_EVERY_S = 5;

export interface RideOpening {
  courseId: string;
  ftpW: number;
  massKg: number;
}

export type RideMoment = Omit<TallySecond, 't'>;

export interface RideKeeperDeps {
  /** Écrit la sortie au carnet, ou la remplace (même `id`). */
  save: (entry: RideEntry) => void;
  /** La sortie vient de s'écrire et continue : ce qu'elle a déjà réussi peut s'annoncer. */
  progressed?: (rideId: string) => void;
  /** La sortie en cours, toutes les `LIVE_EVERY_S` secondes comptées, dès `MIN_PEDALING_S`. */
  live?: (entry: RideEntry) => void;
  clock?: () => number;
  /** Part aléatoire de l'identifiant d'une sortie : deux appareils partis à la même milliseconde ne se mêlent pas. */
  random?: () => string;
}

interface Planned {
  workout: Workout;
  ftpW: number;
  plannedDay: string | undefined;
}

/**
 * La sortie en cours, tenue pour le carnet : elle s'ouvre au départ, compte une fois par seconde, s'écrit en route et à la
 * fin. Elle ne sait ni d'où viennent les mesures, ni où le carnet est gardé.
 */
export class RideKeeper {
  private tally: RideTally | undefined;
  private openedId = '';
  private second = 0;
  private unsaved = 0;
  private unshown = 0;
  private workout: Planned | undefined;
  private readonly clock: () => number;
  private readonly random: () => string;

  constructor(private readonly deps: RideKeeperDeps) {
    this.clock = deps.clock ?? (() => Date.now());
    this.random = deps.random ?? (() => Math.random().toString(36).slice(2, 8));
  }

  open(opening: RideOpening): void {
    this.close();
    const startMs = this.clock();
    const d = new Date(startMs);
    this.openedId = `${startMs}-${this.random()}`;
    this.tally = new RideTally({ ...opening, id: this.openedId, startMs, day: localDay(startMs), startMinute: d.getHours() * 60 + d.getMinutes() });
    this.second = 0;
    this.unsaved = 0;
    this.unshown = 0;
    if (this.workout) this.tally.workoutStarted(this.workout.workout, this.workout.ftpW, this.workout.plannedDay);
  }

  /** À chaque pas de la sortie (plusieurs par seconde) : seul le premier d'une seconde est compté. */
  tick(moment: () => RideMoment): void {
    if (!this.tally) return;
    const t = Math.floor(this.clock() / 1000);
    if (t <= this.second) return;
    this.second = t;
    this.tally.add({ t, ...moment() });
    if (++this.unsaved >= SAVE_EVERY_S) this.saveOnTheWay();
    if (++this.unshown >= LIVE_EVERY_S) this.show();
  }

  /** Le trajet de la sortie est déplacé : voir `RideTally.relocated`. */
  relocated(): void {
    this.tally?.relocated();
  }

  /** Un segment mené au bout pendant la sortie : voir `RideTally.segmentDone`. */
  segmentDone(id: string, ms: number): void {
    this.tally?.segmentDone(id, ms);
  }

  /** La séance peut démarrer avant la sortie qui la porte : elle est retenue jusqu'à sa fin. */
  workoutStarted(workout: Workout, ftpW: number, plannedDay?: string): void {
    this.workout = { workout, ftpW, plannedDay };
    this.tally?.workoutStarted(workout, ftpW, plannedDay);
  }

  workoutTarget(targetW: number | undefined, stepIndex: number): void {
    this.tally?.workoutTarget(targetW, stepIndex);
  }

  workoutEnded(completed: boolean): void {
    this.workout = undefined;
    this.tally?.workoutEnded(completed);
    this.saveOnTheWay();
  }

  /** Écrit ce que la sortie compte jusqu'ici (pause, page qui se cache). */
  save(): string | undefined {
    this.unsaved = 0;
    if (!this.tally || this.tally.pedaled < MIN_PEDALING_S) return undefined;
    const entry = this.tally.entry(this.clock());
    this.deps.save(entry);
    return entry.id;
  }

  /** L'identifiant de la sortie en cours. */
  get rideId(): string | undefined {
    return this.tally && this.openedId;
  }

  close(): void {
    this.save();
    this.tally = undefined;
  }

  private show(): void {
    this.unshown = 0;
    if (!this.deps.live || !this.tally || this.tally.pedaled < MIN_PEDALING_S) return;
    this.deps.live(this.tally.entry(this.clock()));
  }

  private saveOnTheWay(): void {
    const id = this.save();
    if (id) this.deps.progressed?.(id);
  }
}
