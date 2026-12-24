import { LookAnnouncer } from '../app/look-announcer';
import { WORLDS } from '../domain/course/courses/worlds';
import type { NetPosition } from '../domain/course/track';
import { Journey } from '../domain/sim/journey';
import type { Wiring } from './wiring';

/** Ce que je fais change par un geste : un coup d'œil par seconde le dit aux autres sans s'abonner à tout. */
const EVERY_MS = 1000;

/** La présence, chargée à part (budget du lancement) : voir presence.ts. */
export function startPresence(w: Wiring): void {
  const announcer = new LookAnnouncer({
    wardrobe: () => w.wardrobe.current(),
    garageSport: () => w.devicesView.sport,
    riding: () => w.rideSession.active,
    running: () => w.runActive(),
    workout: () => w.workoutSession.running,
    group: () => w.group.group !== undefined,
    send: (look) => w.world.setLook(look),
  });

  /** Tant qu'on n'a pas roulé : le départ du parcours choisi à l'accueil. */
  let start: { course: string; pos: NetPosition } | undefined;
  w.world.parkedAt = () => {
    const course = w.home.selectedCourseId();
    if (start?.course !== course) start = { course, pos: new Journey(WORLDS, course).locate(0) };
    return start.pos;
  };

  /** La couleur de leur maillot, pour les points de la carte ; le catalogue se charge au premier autre coureur. */
  let paints: typeof import('../domain/progress/wardrobe/wardrobe').paintsOf | undefined;
  let loading: Promise<void> | undefined;
  w.world.jerseyColorOf = (outfit) => {
    if (paints) return paints(outfit).jersey?.color as number | undefined;
    loading ??= import('../domain/progress/wardrobe/wardrobe').then((m) => void (paints = m.paintsOf));
    return undefined;
  };

  const tick = () => {
    announcer.check();
    w.world.keepAlive();
  };
  tick();
  setInterval(tick, EVERY_MS);
}
