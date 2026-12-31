import { LookAnnouncer } from '../app/look-announcer';
import { StayVisible } from '../infra/net/stay-visible';
import { WORLDS } from '../domain/course/courses/worlds';
import type { NetPosition } from '../domain/course/track';
import { wearingOnSegment } from '../domain/progress/wardrobe/saved';
import { Journey } from '../domain/sim/journey';
import { startJerseys } from './jersey-kit';
import type { Wiring } from './wiring';

/** Ce que je fais change par un geste : un coup d'œil par seconde le dit aux autres sans s'abonner à tout. */
const EVERY_MS = 1000;

/** La présence, chargée à part (budget du lancement) : voir presence.ts. */
export function startPresence(w: Wiring): void {
  const announcer = new LookAnnouncer({
    wardrobe: () => wearingOnSegment(w.wardrobe.current(), w.segmentJersey?.()),
    garageSport: () => w.devicesView.sport,
    riding: () => w.rideSession.active,
    running: () => w.runActive(),
    workout: () => w.workoutSession.running,
    group: () => w.group.group !== undefined,
    send: (look) => w.world.setLook(look),
  });

  /** Tant qu'on n'a pas roulé : le départ du parcours choisi à l'accueil. */
  let start: { course: string; pos: NetPosition } | undefined;
  const visible = new StayVisible(w.world, () => {
    const course = w.home.selectedCourseId();
    if (start?.course !== course) start = { course, pos: new Journey(WORLDS, course).locate(0) };
    return start.pos;
  });
  w.world.onHeard = () => visible.check();

  /** La couleur de leur maillot, pour les points de la carte ; le catalogue se charge au premier autre coureur. */
  let paints: typeof import('../domain/progress/wardrobe/wardrobe').paintsOf | undefined;
  let loading: Promise<void> | undefined;
  w.world.jerseyColorOf = (outfit) => {
    if (paints) return paints(outfit).jersey?.color as number | undefined;
    loading ??= import('../domain/progress/wardrobe/wardrobe').then((m) => void (paints = m.paintsOf));
    return undefined;
  };

  const jerseys = startJerseys(w);
  const tick = () => {
    announcer.check();
    visible.check();
    jerseys.check();
  };
  tick();
  setInterval(tick, EVERY_MS);
}
