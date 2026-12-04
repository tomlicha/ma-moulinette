import { rodeLoop, type CourseLoop } from './course-loops';
import { BEST_WINDOWS, type BestPower, type RideEntry } from './ride-entry';

/**
 * Le barème (docs/design/progression.md). Les points ne sont gardés nulle part : ils se recalculent à partir du carnet,
 * sortie après sortie, dans l'ordre des départs. Une sortie au trainer simulé ne compte pour rien.
 */
export const SCORE = {
  /** Points d'effort au plein tarif par jour ; au-delà, un quart. */
  effortPerDay: 150,
  planned: 40,
  blocks: 20,
  record: 25,
  recordsPerRide: 3,
  /** Les records rapportent à partir de cette sortie : avant, tout en serait un. */
  recordsFromRide: 4,
  loop: 50,
  together: 30,
  togetherS: 600,
} as const;

export type PowerWindow = keyof BestPower;
export const POWER_WINDOWS = Object.keys(BEST_WINDOWS) as PowerWindow[];

export type Gain =
  | { kind: 'effort' | 'planned' | 'blocks' | 'together'; points: number }
  | { kind: 'record'; points: number; window: PowerWindow }
  | { kind: 'loop'; points: number; courseId: string }
  /** Ajouté par progression.ts : un défi réussi. */
  | { kind: 'challenge'; points: number; challengeId: string };

/** Une puissance qui dépasse tout ce que le carnet avait sur la même durée. */
export interface PowerRecord {
  window: PowerWindow;
  watts: number;
  previousW: number;
}

export interface ScoredRide {
  ride: RideEntry;
  /** Rang parmi les sorties qui comptent, à partir de 1. */
  rank: number;
  gains: Gain[];
  points: number;
  totalBefore: number;
  total: number;
  /** Records battus, du plus long effort au plus court, qu'ils rapportent ou non. */
  records: PowerRecord[];
  /** Parcours bouclés pour la première fois. */
  newLoops: string[];
}

const effortPoints = (load: number) => Math.round(load <= SCORE.effortPerDay ? load : SCORE.effortPerDay + (load - SCORE.effortPerDay) / 4);

interface Day {
  load: number;
  togetherS: number;
  planned: Set<string>;
  blocks: boolean;
}

/** Les sorties qui comptent, de la plus ancienne à la plus récente, avec ce que chacune a rapporté. */
export function scoreRides(rides: readonly RideEntry[], loops: readonly CourseLoop[]): ScoredRide[] {
  const counted = rides.filter((r) => !r.simulated).sort((a, b) => a.startMs - b.startMs || a.id.localeCompare(b.id));
  const days = new Map<string, Day>();
  const best: BestPower = {};
  const looped = new Set<string>();
  let total = 0;

  return counted.map((ride, index) => {
    const day = days.get(ride.day) ?? { load: 0, togetherS: 0, planned: new Set<string>(), blocks: false };
    days.set(ride.day, day);
    const gains: Gain[] = [];

    // Arrondi sur le cumul du jour : deux sorties valent ce qu'aurait valu une seule.
    const effort = effortPoints(day.load + ride.load) - effortPoints(day.load);
    day.load += ride.load;
    if (effort > 0) gains.push({ kind: 'effort', points: effort });

    // Une séance planifiée, faite le jour dit, ne paie qu'une fois, même relancée.
    for (const w of ride.workouts) {
      if (!w.completed || w.plannedDay !== ride.day || day.planned.has(w.name)) continue;
      day.planned.add(w.name);
      gains.push({ kind: 'planned', points: SCORE.planned });
    }

    if (!day.blocks && ride.workouts.some((w) => w.completed && w.efforts && w.efforts.total > 0 && w.efforts.held === w.efforts.total)) {
      day.blocks = true;
      gains.push({ kind: 'blocks', points: SCORE.blocks });
    }

    const rank = index + 1;
    const records: PowerRecord[] = [];
    // Du plus long au plus court : les efforts les plus difficiles à battre paient d'abord.
    for (const window of [...POWER_WINDOWS].reverse()) {
      const watts = ride.best[window];
      if (watts === undefined) continue;
      const previousW = best[window];
      if (previousW !== undefined && watts > previousW) records.push({ window, watts, previousW });
      best[window] = Math.max(previousW ?? 0, watts);
    }
    if (rank >= SCORE.recordsFromRide) {
      for (const r of records.slice(0, SCORE.recordsPerRide)) gains.push({ kind: 'record', points: SCORE.record, window: r.window });
    }

    const newLoops = loops.filter((l) => !looped.has(l.id) && rodeLoop(ride.roads, l)).map((l) => l.id);
    for (const courseId of newLoops) {
      looped.add(courseId);
      gains.push({ kind: 'loop', points: SCORE.loop, courseId });
    }

    const before = day.togetherS;
    day.togetherS += ride.togetherS;
    if (before < SCORE.togetherS && day.togetherS >= SCORE.togetherS) gains.push({ kind: 'together', points: SCORE.together });

    const points = gains.reduce((sum, g) => sum + g.points, 0);
    const totalBefore = total;
    total += points;
    return { ride, rank, gains, points, totalBefore, total, records, newLoops };
  });
}

/** Meilleures puissances des sorties qui comptent, depuis `sinceMs` (toutes sans lui). */
export function bestPowers(scored: readonly ScoredRide[], sinceMs = 0): BestPower {
  const best: BestPower = {};
  for (const { ride } of scored) {
    if (ride.startMs < sinceMs) continue;
    for (const window of POWER_WINDOWS) {
      const watts = ride.best[window];
      if (watts !== undefined) best[window] = Math.max(best[window] ?? 0, watts);
    }
  }
  return best;
}
