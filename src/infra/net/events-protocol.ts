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
  /** On m'y a invité : le nom de qui l'a fait en premier. */
  invitedBy?: string;
  /** Les comptes que j'y ai invités. */
  asked: string[];
  /** Ceux de mes amis qui y sont inscrits. */
  going: string[];
  /** J'ai répondu « Non merci » : ni « t’invite » ni enseigne. */
  declined?: boolean;
}
