import { legDistance, type Leg } from '../course/track';
import { SEGMENTS, segmentLengthM, type Segment, type SegmentLeg } from './catalog';

/** Un segment posé sur le trajet du cycliste : ses deux lignes, en distances du trajet. */
export interface PlacedSegment {
  segment: Segment;
  startM: number;
  endM: number;
}

const matches = (leg: Leg | undefined, on: SegmentLeg) => leg !== undefined && leg.edge.id === on.edgeId && leg.forward === on.forward;

/**
 * Les segments que le trajet `legs` parcourt dans leur sens, triés par leur départ. Un segment à plusieurs tronçons n'y est
 * que si les routes consécutives du trajet correspondent toutes.
 */
export function placeSegments(legs: readonly Leg[], segments: readonly Segment[] = SEGMENTS): PlacedSegment[] {
  const placed: PlacedSegment[] = [];
  for (let i = 0; i < legs.length; i++) {
    for (const segment of segments) {
      if (!segment.legs.every((on, k) => matches(legs[i + k], on))) continue;
      const first = segment.legs[0]!;
      const last = segment.legs[segment.legs.length - 1]!;
      placed.push({
        segment,
        startM: legDistance(legs[i]!, first.forward ? first.from : first.to),
        endM: legDistance(legs[i + segment.legs.length - 1]!, last.forward ? last.to : last.from),
      });
    }
  }
  return placed.sort((a, b) => a.startM - b.startM);
}

/**
 * Les tours complets commencés sur `legs`, les routes déjà prises : un tour est posé dès sa première route et le reste tant
 * que chaque route prise ensuite est la sienne. Il n'y a pas à voir le circuit entier d'avance.
 */
export function placeLaps(legs: readonly Leg[], laps: readonly Segment[]): PlacedSegment[] {
  return legs.flatMap((leg, i) =>
    laps
      .filter((lap) => lap.legs.every((on, k) => i + k >= legs.length || matches(legs[i + k], on)))
      .map((segment) => {
        const first = segment.legs[0]!;
        const startM = legDistance(leg, first.forward ? first.from : first.to);
        return { segment, startM, endM: startM + segmentLengthM(segment) };
      }),
  );
}
