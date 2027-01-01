import { tr } from '../shared/i18n/tr';
import type { NextStep } from '../domain/garage/next-step';
import { nextStep } from '../domain/garage/next-step';
import { WORLDS } from '../domain/course/courses/worlds';
import { scaleFor } from '../domain/workout/scale';
import { courseSummary } from '../ui/home/course-selection';
import { workoutCard } from '../ui/home/home-workouts-model';
import { TripBarView, workoutSlot, type OpenSlot } from '../ui/home/trip-bar-view';
import type { Wiring } from './wiring';

/**
 * La barre « ta sortie » du garage (docs/design/accueil-garage.md), chargée avec lui (budget du lancement) : le parcours,
 * la séance et l'appareil du moment, et la prochaine étape sur le grand bouton. `open` ouvre ce que montre une case. En
 * ancien menu, elle laisse « Rouler » à l'accueil.
 */
export function composeTripBar(w: Wiring, classic: () => boolean, open: OpenSlot): void {
  const view = new TripBarView(open);
  let next: NextStep | undefined;

  const link = (role: 'trainer' | 'treadmill' | 'footpod') => {
    const trainer = role === 'trainer';
    // L'état du trainer se lit à sa source : à l'événement, la liste des appareils ne l'a pas encore.
    const state = trainer ? w.trainerCtl.state : w.devices.states[role];
    const live = trainer ? w.trainerCtl.name : w.devices.runDevice(role)?.name;
    return { state, waiting: trainer ? w.devices.trainerWaiting : w.devices.runWaiting(role), name: (state === 'connected' && live) || w.devices.known(role)?.name };
  };

  w.tripBar = {
    refresh: () => {
      next = classic()
        ? undefined
        : nextStep({
            sport: w.devicesView.sport,
            riding: w.rideSession.active || w.runActive(),
            trainer: link('trainer'),
            treadmill: link('treadmill'),
            footpod: link('footpod'),
          });
      view.showStep(next);
      if (!next) return;
      const course = WORLDS.course(w.home.selectedCourseId())!;
      view.show('course', { label: tr('Parcours'), value: course.name, detail: courseSummary(WORLDS.courseStats(course)) });
      const wo = w.workoutSession.workout;
      const card = wo && workoutCard(w.homeWorkouts.choice, wo, scaleFor(wo.sport, w.readFtp(), w.settings.runPace()));
      view.show('workout', workoutSlot(card, !!w.planNotes().today, w.devicesView.sport === 'run'));
    },
    start: () => {
      if (next?.act !== 'connect') return false;
      open('device', view.ride);
      return true;
    },
  };
}

/** Le garage n'a pas pu se charger : les séances ont leur panneau, les appareils leur écran, les parcours défilent. */
export function openWithoutGarage(w: Wiring): OpenSlot {
  return (slot, from) => {
    if (slot === 'device') w.router.go('appareils');
    else if (slot === 'workout') w.homeWorkouts.open(from);
    else document.getElementById('home-course-next')?.click();
  };
}
