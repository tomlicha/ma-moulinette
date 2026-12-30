/**
 * Les maillots des records du jour (docs/design/segments.md) : à pois rouges pour le meilleur temps d'une montée sur 24 h,
 * vert pour celui d'un sprint. Les deux à la fois : le vert.
 */
import { segmentById, type SegmentKind } from './catalog';

export type JerseyKind = 'polka' | 'green';

/** Un temps candidat : le serveur en donne au moins le meilleur de chaque segment sur 24 h. */
export interface JerseyBest {
  segmentId: string;
  userId: string;
  durationMs: number;
  atMs: number;
}

export const jerseyFor = (kind: Exclude<SegmentKind, 'lap'>): JerseyKind => (kind === 'climb' ? 'polka' : 'green');

/** Qui porte quel maillot : par segment, le plus rapide (à égalité, le premier arrivé). */
export function jerseyHolders(bests: readonly JerseyBest[]): Map<string, JerseyKind> {
  const first = new Map<string, JerseyBest>();
  for (const b of bests) {
    const held = first.get(b.segmentId);
    if (!held || b.durationMs < held.durationMs || (b.durationMs === held.durationMs && b.atMs < held.atMs)) first.set(b.segmentId, b);
  }
  const worn = new Map<string, JerseyKind>();
  for (const { segmentId, userId } of first.values()) {
    const segment = segmentById(segmentId);
    if (segment && segment.kind !== 'lap' && worn.get(userId) !== 'green') worn.set(userId, jerseyFor(segment.kind));
  }
  return worn;
}
