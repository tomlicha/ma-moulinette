/**
 * Les gouttes (docs/superpowers/specs/2026-12-31-boutique-design.md), la monnaie de la boutique : comme les points, rien
 * n'est gardé, elles se recalculent à partir des sorties qui comptent. Le trainer simulé n'en fait pas partie.
 */
import { rodeLoop, type CourseLoop } from '../course-loops';
import type { ScoredRide } from '../score';

/** Le barème ; le pédalage donne une goutte par minute. */
export const CREDITS = { pedalPerDay: 180, firstLoop: 100, repeatLoop: 20, segmentRecord: 30, segmentRecordsPerRide: 3 } as const;

export type CreditKind = 'pedal' | 'loop' | 'record' | 'challenge';

export interface RideCredits {
  rideId: string;
  startMs: number;
  endMs: number;
  credits: number;
  gains: { kind: CreditKind; credits: number }[];
}

const pedalCredits = (seconds: number) => Math.min(CREDITS.pedalPerDay, Math.floor(seconds / 60));

/** `scored` : de la plus ancienne à la plus récente, avec les défis réussis dans leurs gains (`progressionOf`). */
export function earningsOf(scored: readonly ScoredRide[], loops: readonly CourseLoop[]): RideCredits[] {
  const pedaled = new Map<string, number>();
  const looped = new Set<string>();
  /** Parcours déjà payés, par jour. */
  const paid = new Set<string>();
  /** Meilleur temps de chaque segment, en ms. */
  const best = new Map<string, number>();

  return scored.map(({ ride, gains: points }) => {
    const gains: RideCredits['gains'] = [];
    const add = (kind: CreditKind, credits: number) => credits > 0 && gains.push({ kind, credits });

    // Arrondi sur le cumul du jour : deux sorties valent ce qu'aurait valu une seule.
    const before = pedaled.get(ride.day) ?? 0;
    pedaled.set(ride.day, before + ride.pedalingS);
    add('pedal', pedalCredits(before + ride.pedalingS) - pedalCredits(before));

    for (const loop of loops) {
      const key = `${ride.day}/${loop.id}`;
      if (paid.has(key) || !rodeLoop(ride.roads, loop)) continue;
      paid.add(key);
      add('loop', looped.has(loop.id) ? CREDITS.repeatLoop : CREDITS.firstLoop);
      looped.add(loop.id);
    }

    let records = 0;
    for (const { id, ms } of ride.segments ?? []) {
      const previous = best.get(id);
      if (previous !== undefined && ms < previous && records < CREDITS.segmentRecordsPerRide) {
        records++;
        add('record', CREDITS.segmentRecord);
      }
      best.set(id, Math.min(previous ?? ms, ms));
    }

    for (const gain of points) if (gain.kind === 'challenge') add('challenge', gain.points);

    return { rideId: ride.id, startMs: ride.startMs, endMs: ride.endMs, credits: gains.reduce((sum, g) => sum + g.credits, 0), gains };
  });
}

export const totalCredits = (earnings: readonly RideCredits[]): number => earnings.reduce((sum, r) => sum + r.credits, 0);

/** Les gouttes des sorties qui recouvrent la période d'un récapitulatif. */
export const creditsBetween = (earnings: readonly RideCredits[], fromMs: number, toMs: number): number =>
  totalCredits(earnings.filter((r) => r.startMs <= toMs && r.endMs >= fromMs));
