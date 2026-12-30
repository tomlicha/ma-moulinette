import type { EventVisibility } from '../shared/protocol/events';

/** Les choix de « Proposer une sortie », tels qu'on les saisit. */
export interface PlanDraft {
  /** « AAAA-MM-JJ ». */
  date: string;
  /** « HH:MM ». */
  time: string;
  workoutValue: string;
  courseId: string;
  visibility: EventVisibility;
}
