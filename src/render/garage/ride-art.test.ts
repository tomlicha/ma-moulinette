import { describe, expect, it } from 'vitest';
import { WORLDS } from '../../domain/course/courses/worlds';
import type { Workout } from '../../domain/workout/model';
import { posterProfile } from './poster-art';
import { rideArt } from './ride-art';
import { sessionMounts } from './session-mounts';

const workout: Workout = { name: 'x', steps: [{ kind: 'steady', durationS: 3600, target: { kind: 'ftp', from: 0.9, to: 0.9 } }], messages: [], warnings: [] };

describe('le dessin d’une affiche de sortie', () => {
  it('une séance : ses montagnes, à la FTP du coureur', () => {
    expect(rideArt('col', workout, 250)).toEqual({ kind: 'session', mounts: sessionMounts(workout, 250) });
  });

  it('une balade : le relief du parcours', () => {
    const course = WORLDS.course('col')!;
    expect(rideArt('col', { ...workout, freeRide: true }, 250)).toEqual({ kind: 'course', relief: posterProfile(WORLDS.worldOf('col'), course) });
  });

  it('un parcours inconnu (version plus ancienne) : le relief du premier parcours, comme ailleurs', () => {
    expect(rideArt('ailleurs', { ...workout, freeRide: true }, 250)).toEqual(rideArt(WORLDS.course()!.id, { ...workout, freeRide: true }, 250));
  });
});
