/**
 * Ce que montre le dessin d'une affiche de sortie (ride-poster.ts) : la séance en montagnes, ou le relief du parcours pour
 * une balade.
 */
import { WORLDS } from '../../domain/course/courses/worlds';
import type { Workout } from '../../domain/workout/model';
import { posterProfile } from './poster-art';
import type { PosterArt } from './ride-poster';
import { sessionMounts } from './session-mounts';

/** Le relief d'un parcours, lu une fois. */
const reliefs = new Map<string, number[]>();

function relief(courseId: string): number[] {
  let found = reliefs.get(courseId);
  if (!found) {
    const course = WORLDS.course(courseId);
    found = course ? posterProfile(WORLDS.worldOf(courseId), course) : [];
    reliefs.set(courseId, found);
  }
  return found;
}

export function rideArt(courseId: string, workout: Workout, ftpW: number): PosterArt {
  return workout.freeRide ? { kind: 'course', relief: relief(courseId) } : { kind: 'session', mounts: sessionMounts(workout, ftpW) };
}
