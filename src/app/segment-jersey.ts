import { isSection } from '../domain/segments/catalog';
import { jerseyFor, type JerseyKind } from '../domain/segments/jerseys';
import type { SegmentBoard } from '../domain/segments/boards';
import type { SegmentProgress } from './segment-session';

/**
 * Le maillot qu'on enfile le temps d'un segment (docs/design/segments.md) : en cours de chrono sur une montée ou un sprint
 * dont on détient le record du jour, et seulement là. Signale quand il change.
 */
export class SegmentJersey {
  private readonly holder = new Map<string, boolean>();
  private kind: JerseyKind | undefined;

  constructor(private readonly changed: () => void) {}

  get current(): JerseyKind | undefined {
    return this.kind;
  }

  board(me: string | undefined, board: SegmentBoard): void {
    this.holder.set(board.segmentId, me !== undefined && board.day[0]?.userId === me);
  }

  progress(progress: SegmentProgress | undefined): void {
    const segment = progress?.phase === 'running' ? progress.placed.segment : undefined;
    const kind = segment && isSection(segment.kind) && this.holder.get(segment.id) ? jerseyFor(segment.kind) : undefined;
    if (kind === this.kind) return;
    this.kind = kind;
    this.changed();
  }
}
