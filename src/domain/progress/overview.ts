import { highlightsOf, MAX_HIGHLIGHTS, RECENT_DAYS, weekOf, type Highlight } from './highlights';
import { levelAt, type Level } from './level';
import type { BestPower, RideEntry } from './ride-entry';
import { bestPowers, type Gain, type ScoredRide } from './score';

/** Ce que les écrans montrent de la progression (docs/design/progression.md), tiré des sorties comptées. */

/** Ce qu'une sortie, telle que le récapitulatif la voit, a rapporté. */
export interface RideGains {
  points: number;
  gains: Gain[];
  /** Niveau après la sortie, et s'il vient d'être gagné. */
  level: Level;
  levelUp: boolean;
  highlights: Highlight[];
}

const ORDER: Highlight['kind'][] = ['record', 'loop', 'recent', 'blocks', 'distanceMark', 'longest', 'week', 'ridden'];

/**
 * Ce qu'ont rapporté les sorties du carnet qui recouvrent la période du récapitulatif. Il y en a plusieurs quand la sortie
 * a été arrêtée puis reprise ; aucune quand elle ne compte pas (trop courte, trainer simulé).
 */
export function gainsBetween(scored: readonly ScoredRide[], fromMs: number, toMs: number): RideGains | undefined {
  const mine = scored.map((s, i) => ({ s, i })).filter(({ s }) => s.ride.startMs <= toMs && s.ride.endMs >= fromMs);
  if (!mine.length) return undefined;
  const first = mine[0]!.s;
  const last = mine.at(-1)!.s;
  const all = mine.flatMap(({ i }) => highlightsOf(scored, i));
  const feats = all.some((h) => h.kind !== 'ridden') ? all.filter((h) => h.kind !== 'ridden') : all.slice(-1);
  const keyed = new Map(feats.map((h) => [`${h.kind}${'window' in h ? h.window : ''}${'courseId' in h ? h.courseId : ''}`, h]));
  const level = levelAt(last.total);
  return {
    points: last.total - first.totalBefore,
    gains: mine.flatMap(({ s }) => s.gains),
    level,
    levelUp: level.level > levelAt(first.totalBefore).level,
    highlights: [...keyed.values()].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)).slice(0, MAX_HIGHLIGHTS),
  };
}

export interface Overview {
  total: number;
  level: Level;
  weekPoints: number;
  /** Les points de chaque jour de la semaine en cours, du lundi au dimanche. */
  weekDays: number[];
  distanceM: number;
  /** Les dernières sorties, la plus récente d'abord. */
  recent: ScoredRide[];
  bestRecent: BestPower;
  bestEver: BestPower;
}

export function overviewOf(scored: readonly ScoredRide[], today: string, nowMs: number, max: number): Overview {
  const total = scored.at(-1)?.total ?? 0;
  const week = weekOf(today);
  const inWeek = (ride: RideEntry) => weekOf(ride.day) === week;
  const weekDays = [0, 0, 0, 0, 0, 0, 0];
  for (const s of scored) {
    if (inWeek(s.ride)) weekDays[(new Date(`${s.ride.day}T00:00:00Z`).getUTCDay() + 6) % 7]! += s.points;
  }
  return {
    total,
    level: levelAt(total),
    weekPoints: weekDays.reduce((sum, points) => sum + points, 0),
    weekDays,
    distanceM: scored.reduce((sum, s) => sum + s.ride.distanceM, 0),
    recent: scored.slice(-max).reverse(),
    bestRecent: bestPowers(scored, nowMs - RECENT_DAYS * 86_400_000),
    bestEver: bestPowers(scored),
  };
}
