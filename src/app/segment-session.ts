import type { Leg } from '../domain/course/track';
import { isSection, SEGMENTS } from '../domain/segments/catalog';
import { placeLaps, placeSegments, type PlacedSegment } from '../domain/segments/placement';
import { ANNOUNCE_M, SegmentTimer, type CancelReason, type SegmentEvent, type TimerTick } from '../domain/segments/timer';
import type { Journey } from '../domain/sim/journey';
import type { RideSnapshot } from '../domain/sim/ride';
import { TypedEmitter } from '../shared/util/typed-emitter';

export interface SegmentSessionDeps {
  journey: Journey;
  /** Faux quand un temps ne compterait pas (groupe, suivi, palier en roue libre). */
  eligible: () => boolean;
}

/** Où l'on en est du segment à venir ou en cours, pour l'écran. */
export interface SegmentProgress {
  placed: PlacedSegment;
  phase: 'approach' | 'running';
  /** Distance jusqu'au départ, en m (0 en cours). */
  toStartM: number;
  /** Distance faite dans le segment, en m (0 en approche). */
  atM: number;
  toEndM: number;
  elapsedMs: number;
}

/** De quoi poser le plus long segment à plusieurs routes (un tour de vélodrome) au-delà de l'annonce, en m. */
const LOOK_M = ANNOUNCE_M + 600;
const SECTIONS = SEGMENTS.filter((s) => isSection(s.kind));
/** À plusieurs routes et posés au fur et à mesure : au départ, la suite du trajet n'est pas encore connue. */
const LONG = (['lap', 'round-trip'] as const).map((kind) => SEGMENTS.filter((s) => s.kind === kind));
/** Ceux d'une même famille ne se chevauchent pas (un test le vérifie) : un chrono par famille les suit. */
const UNSHOWN = (['bend', 'sector', 'descent'] as const).map((kind) => SEGMENTS.filter((s) => s.kind === kind));

/** Un chrono qui tourne à part, sans rien montrer en route : seul son temps sort à la ligne. */
const behind = (place: (legs: readonly Leg[]) => PlacedSegment[]) => ({ timer: new SegmentTimer(), place });

/**
 * Le segment de la sortie en cours : à chaque pas, il pose les segments sur le trajet et fait tourner le chrono.
 * Événements : `events` (annonce, départ, arrivée, abandon) et `progress` à chaque pas d'approche ou de chrono, puis une
 * fois `undefined` quand il n'y a plus rien à montrer.
 */
export class SegmentSession extends TypedEmitter<{
  events: [events: SegmentEvent[]];
  progress: [progress: SegmentProgress | undefined];
}> {
  private readonly timer = new SegmentTimer();
  /** Les tours complets, les allers-retours, les virages, les secteurs et les descentes, par-dessus les montées et les sprints. */
  private readonly behind = [...LONG.map((family) => behind((legs) => placeLaps(legs, family))), ...UNSHOWN.map((family) => behind((legs) => placeSegments(legs, family)))];
  private shown = false;

  constructor(private readonly deps: SegmentSessionDeps) {
    super();
  }

  /** Un segment se chronomètre en ce moment. */
  get timing(): boolean {
    return this.timer.running !== undefined;
  }

  tick({ snapshot, powerW }: { snapshot: RideSnapshot; powerW: number }): void {
    const distanceM = snapshot.distanceM;
    // En cours, on regarde depuis le départ du segment : ses routes déjà passées doivent rester sur le trajet posé.
    const fromM = this.timer.running?.placed.startM ?? distanceM;
    const ahead = placeSegments(this.deps.journey.legsAhead(fromM, distanceM - fromM + LOOK_M), SECTIONS);
    const step = { distanceM, tMs: snapshot.elapsedS * 1000, powerW, eligible: this.deps.eligible() };
    const events = this.timer.update({ ...step, ahead });
    // Les temps du fond d'abord : à une ligne commune (l'arrivée à l'Alpe), c'est la montée qui reste à l'écran.
    this.publish([...this.timesBehind(step), ...events], distanceM);
  }

  /** La sortie s'interrompt ou se déplace : le segment en cours est perdu. */
  cancel(reason: CancelReason): void {
    for (const { timer } of this.behind) timer.cancel(reason);
    this.publish(this.timer.cancel(reason), 0);
  }

  private timesBehind(step: Omit<TimerTick, 'ahead'>): SegmentEvent[] {
    return this.behind.flatMap(({ timer, place }) => {
      const fromM = timer.running?.placed.startM ?? step.distanceM;
      const ahead = place(this.deps.journey.legsAhead(fromM, step.distanceM - fromM));
      return timer.update({ ...step, ahead }).filter((e) => e.type === 'finish');
    });
  }

  private publish(events: SegmentEvent[], distanceM: number): void {
    if (events.length) this.emit('events', events);
    const progress = this.progressAt(distanceM);
    if (progress || this.shown) this.emit('progress', progress);
    this.shown = progress !== undefined;
  }

  private progressAt(distanceM: number): SegmentProgress | undefined {
    const running = this.timer.running;
    if (running) {
      const { placed, elapsedMs } = running;
      return { placed, phase: 'running', toStartM: 0, atM: distanceM - placed.startM, toEndM: placed.endM - distanceM, elapsedMs };
    }
    const placed = this.timer.announced;
    return placed && { placed, phase: 'approach', toStartM: placed.startM - distanceM, atM: 0, toEndM: placed.endM - distanceM, elapsedMs: 0 };
  }
}
