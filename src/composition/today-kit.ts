import { tr } from '../shared/i18n/tr';
import { TodayChoice } from '../app/today-choice';
import { localDay } from '../domain/workout/plan-return';
import type { Sport } from '../domain/workout/model';
import { planNotes, weekDate } from '../domain/workout/today-choice';
import type { Wiring } from './wiring';

/**
 * La séance du jour (app/today-choice.ts), chargée à part (budget du lancement) par composition/workout.ts. `early` : un
 * choix fait à la main avant que ce module soit là.
 */
export function createTodayKit(w: Wiring, early: string | undefined) {
  const today = () => localDay(Date.now());
  const sport = (): Sport => (w.devicesView.sport === 'run' ? 'run' : 'ride');
  const choice = new TodayChoice({
    store: w.prefs,
    sessions: () => w.library.list(),
    resolves: (value) => !!w.catalog.resolve(value),
    today,
    current: () => w.homeWorkouts.choice,
    // Rien ne change sous les roues, ni sur l'écran Sortie, où un coup de pédale ferait partir la séance.
    busy: () =>
      w.rideSession.active || w.runActive() || w.workoutSession.running || !!w.group?.group || (w.departure !== undefined && w.departure.phase !== 'idle') || w.router?.current() === 'sortie',
    select: (value) => w.chooseWorkout(value),
  });
  if (early !== undefined) choice.keep(sport(), early);
  // De retour à l'accueil (une sortie finie, un autre écran) : la séance du jour reprend sa place.
  const home = document.querySelector<HTMLElement>('[data-view="accueil"]')!;
  new MutationObserver(() => {
    if (!home.hidden && !w.workoutSession.running) w.refreshWorkoutChoices();
  }).observe(home, { attributes: true, attributeFilter: ['hidden'] });
  /** Ce que le tableau et « Ta sortie » disent de l'agenda. */
  const notes = (): { today: boolean; next: string | undefined } => {
    const n = planNotes(w.library.list(), sport(), today(), w.homeWorkouts.choice);
    return { today: n.today, next: n.next && tr('puis {day} : {name}', { day: weekDate(n.next.day), name: n.next.name }) };
  };
  return {
    notes,
    /** Ce qui précède le nom de la séance sur « Ta sortie ». */
    lead: () => (notes().today ? tr('Prévu aujourd’hui : ') : tr('avec ')),
    apply: () => choice.apply(sport()),
    keep: (value: string) => choice.keep(sport(), value),
    forget: (value: string) => choice.forget(value),
  };
}
