import type { CourseLoop } from '../domain/progress/course-loops';
import type { Level } from '../domain/progress/level';
import { liveLevel } from '../domain/progress/live-level';
import type { RideEntry } from '../domain/progress/ride-entry';

export interface LevelWatchDeps {
  /** Le carnet, tel qu'il est gardé. */
  past: () => readonly RideEntry[];
  loops: readonly CourseLoop[];
}

/** Le niveau pendant la sortie, et les niveaux à fêter : chacun une seule fois. */
export class LevelWatch {
  private readonly told = new Set<number>();

  constructor(private readonly deps: LevelWatchDeps) {}

  /** `current` : la sortie en cours en mémoire, ou rien tant qu'elle ne compte pas. */
  update(current: RideEntry | undefined): { level: Level; fresh: number[] } {
    const { level, passed } = liveLevel(this.deps.past(), current, this.deps.loops);
    const fresh = passed.filter((n) => !this.told.has(n));
    for (const n of fresh) this.told.add(n);
    return { level, fresh };
  }
}
