/** Un rendez-vous de groupe tel que `/api/events` le donne à la page (src/server/events.ts). */
import type { Workout } from '../../domain/workout/model';
import type { EventVisibility } from '../../shared/protocol/events';

export interface GroupEvent {
  id: string;
  /** Le nom du créateur. */
  name: string;
  mine: boolean;
  workout: Workout;
  courseId: string;
  /** Départ, en ms UTC. */
  startAt: number;
  durationS: number;
  visibility: EventVisibility;
  cancelled: boolean;
  joined: boolean;
  /** Les noms des inscrits, le créateur compris. */
  riders: string[];
  /** J'ai ajouté le créateur à mes amis. */
  friend: boolean;
}
