/** Les classements d'un segment (docs/design/segments.md) : le meilleur temps de chaque coureur, sur 24 h et de toujours. */

export const DAY_MS = 86_400_000;

export interface SegmentRecord {
  userId: string;
  name: string;
  durationMs: number;
  atMs: number;
  /** Le temps à chaque passage (timer.ts), quand le serveur l'a joint. */
  splitsMs?: number[];
}

export interface SegmentBoard {
  segmentId: string;
  day: SegmentRecord[];
  all: SegmentRecord[];
}

/** Du plus rapide au plus lent, un seul rang par coureur ; à égalité, le premier arrivé. `sinceMs` est exclu. */
export function rankRecords(records: readonly SegmentRecord[], sinceMs: number, limit: number): SegmentRecord[] {
  const sorted = records.filter((r) => r.atMs > sinceMs).sort((a, b) => a.durationMs - b.durationMs || a.atMs - b.atMs);
  const seen = new Set<string>();
  return sorted.filter((r) => !seen.has(r.userId) && !!seen.add(r.userId)).slice(0, limit);
}

/** Le rang (1 = premier) qu'aurait `userId` avec ce temps parmi les autres coureurs de `records`. */
export function rankOf(records: readonly SegmentRecord[], userId: string, durationMs: number): number {
  const mine = records.find((r) => r.userId === userId && r.durationMs === durationMs);
  const ahead = records.filter((r) => r.userId !== userId && (r.durationMs < durationMs || (r.durationMs === durationMs && (!mine || r.atMs < mine.atMs))));
  return 1 + new Set(ahead.map((r) => r.userId)).size;
}
