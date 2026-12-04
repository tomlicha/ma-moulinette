import type { PowerWindow, ScoredRide } from './score';
import { bestPowers, POWER_WINDOWS, SCORE } from './score';

/** Les faits marquants d'une sortie (docs/design/progression.md) : trois au plus, et toujours au moins un. */
export const MAX_HIGHLIGHTS = 3;
/** Records de puissance montrés au plus : les autres faits gardent une place. */
const MAX_RECORDS = 2;
export const RECENT_DAYS = 90;
const DAY_MS = 86_400_000;
const DISTANCE_MARKS_KM = [100, 250, 500, 1000, 2000, 5000, 10_000, 20_000];

export type Highlight =
  | { kind: 'record'; window: PowerWindow; watts: number; gainW: number }
  | { kind: 'recent'; window: PowerWindow; watts: number }
  | { kind: 'loop'; courseId: string }
  | { kind: 'blocks'; total: number }
  | { kind: 'distanceMark'; markKm: number; totalM: number }
  | { kind: 'longest'; distanceM: number }
  | { kind: 'week'; rides: number; movingS: number }
  | { kind: 'ridden'; distanceM: number; totalM: number };

/** Le lundi de la semaine d'un jour « AAAA-MM-JJ ». */
export function weekOf(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

function recentBest(history: readonly ScoredRide[], current: ScoredRide): Highlight | undefined {
  const recent = bestPowers(history, current.ride.startMs - RECENT_DAYS * DAY_MS);
  for (const window of [...POWER_WINDOWS].reverse()) {
    const watts = current.ride.best[window];
    const before = recent[window];
    if (watts === undefined || before === undefined || watts <= before) continue;
    if (!current.records.some((r) => r.window === window)) return { kind: 'recent', window, watts };
  }
  return undefined;
}

/** Les faits marquants de la sortie `scored[index]`, du plus fort au plus modeste, au vu des sorties d'avant. */
export function highlightsOf(scored: readonly ScoredRide[], index: number): Highlight[] {
  const current = scored[index];
  if (!current) return [];
  const { ride, rank } = current;
  const history = scored.slice(0, index);
  const settled = rank >= SCORE.recordsFromRide;
  const out: Highlight[] = [];

  if (settled) {
    for (const r of current.records.slice(0, MAX_RECORDS)) out.push({ kind: 'record', window: r.window, watts: r.watts, gainW: r.watts - r.previousW });
  }
  for (const courseId of current.newLoops) out.push({ kind: 'loop', courseId });
  if (settled) {
    const recent = recentBest(history, current);
    if (recent) out.push(recent);
  }
  const held = ride.workouts.find((w) => w.completed && w.efforts && w.efforts.total > 0 && w.efforts.held === w.efforts.total);
  if (held?.efforts) out.push({ kind: 'blocks', total: held.efforts.total });

  const beforeM = history.reduce((sum, s) => sum + s.ride.distanceM, 0);
  const totalM = beforeM + ride.distanceM;
  const mark = DISTANCE_MARKS_KM.filter((km) => beforeM < km * 1000 && totalM >= km * 1000).at(-1);
  if (mark !== undefined) out.push({ kind: 'distanceMark', markKm: mark, totalM });
  if (settled && history.every((s) => s.ride.distanceM < ride.distanceM)) out.push({ kind: 'longest', distanceM: ride.distanceM });

  const week = weekOf(ride.day);
  const sameWeek = [...history, current].filter((s) => weekOf(s.ride.day) === week);
  if (sameWeek.length > 1) out.push({ kind: 'week', rides: sameWeek.length, movingS: sameWeek.reduce((sum, s) => sum + s.ride.movingS, 0) });

  // Un jour sans exploit reçoit un fait simple et juste.
  if (!out.length) out.push({ kind: 'ridden', distanceM: ride.distanceM, totalM });
  return out.slice(0, MAX_HIGHLIGHTS);
}
