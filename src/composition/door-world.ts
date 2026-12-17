import { DoorWorld } from '../app/door-world';
import { RestCadence } from '../app/rest-cadence';
import type { GarageStage } from '../app/garage-stage';
import { whenPrepared } from '../app/view-prepared';
import { WORLDS } from '../domain/course/courses/worlds';
import type { CourseDef } from '../domain/course/network';
import { DoorPortal } from '../domain/garage/door-portal';
import { passagePose } from '../domain/garage/portal';
import type { GarageView } from '../render/garage/garage-view';
import { RideUnderlayView } from '../ui/ride/ride-underlay-view';
import type { Wiring } from './wiring';

/** Cadence des jambes de l'avatar de la route entre le seuil et le passage, en tr/min (le garage n'en mesure pas). */
const DOOR_CADENCE_RPM = 75;

/** Ce que la porte lit du garage. */
export interface DoorGarage {
  stage: Pick<GarageStage, 'frame' | 'redraw'>;
  /** La scène 3D en place ; `undefined` tant qu'elle n'est pas là. */
  view: () => GarageView | undefined;
  /** Ce qui suit chaque image du garage. */
  frameHooks: Set<() => void>;
  /** Mouvements réduits : le monde est dessiné sans s'animer. */
  reducedMotion: boolean;
}

/**
 * Branche la porte du garage sur le monde (app/door-world.ts) : la section Sortie dessous, son canevas seul, avec la
 * caméra du garage ramenée au départ du parcours (`DoorPortal`). Tant que cette caméra est immobile, la route a sa propre
 * cadence et ne se dessine que dans l'ouverture de la porte ; dès qu'elle avance (le départ), elle suit le garage image
 * par image, en entier. Chargé avec le garage, à part du lancement.
 */
export function composeDoorWorld(w: Wiring, g: DoorGarage): DoorWorld {
  const underlay = new RideUnderlayView();
  let portal: DoorPortal | undefined;
  let raf = 0;
  let cadence = new RestCadence();
  let lastDraw = 0;
  let riderOut = false;

  /** Une sortie ou une course tourne : la porte montre l'endroit où l'on est. */
  const riding = () => w.rideSession.active || w.runActive();
  const distanceM = () => (riding() ? (w.runLive()?.frame.snapshot.distanceM ?? w.rideSession.snapshot?.distanceM ?? 0) : 0);
  const still = () => g.reducedMotion || !!g.view()?.slow;
  /**
   * La caméra est de près ou glisse vers un cadrage (vestiaire, vitrine, retour) : la porte n'est pas à l'écran, et le
   * zoom a besoin de toute la puce. La route ne se dessine pas, et reprend au retour. Jamais pendant un départ.
   */
  const zoomed = () => !!g.view()?.zoomed && !g.stage.frame?.exitDoor;

  const draw = (now = performance.now()) => {
    const view = g.view();
    const frame = g.stage.frame;
    const ride = w.rideViews.view;
    if (!portal || !view || !frame || !ride) return;
    const dtS = lastDraw ? (now - lastDraw) / 1000 : 1 / 60;
    lastDraw = now;
    const r = portal.frame(frame, view.cameraFrame(), frame.speed > 0 ? DOOR_CADENCE_RPM : 0);
    ride.drawDeparture(r.ride, dtS, view.doorOpening());
    if (r.riderOut !== riderOut) view.setRiderHidden((riderOut = r.riderOut));
  };

  const rest = (now: number) => {
    raf = requestAnimationFrame(rest);
    if (!still() && !zoomed() && cadence.due(now, g.stage.frame?.exitDoor)) draw(now);
  };

  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    portal = undefined;
  };

  const door = new DoorWorld({
    worldReady: () => whenPrepared(w.rideViews),
    place: () => {
      if (riding()) return;
      w.journey.setCourse(w.home.selectedCourseId());
      w.syncViewWorld();
    },
    setDoor: (s) => {
      g.view()?.setPortal(s);
      g.stage.redraw(); // la scène dort au repos : la porte bouge tout de suite
    },
    doorDown: () => g.view()?.doorDown ?? true,
    show: () => {
      const ride = w.rideViews.view;
      if (!ride) return;
      stop();
      portal = new DoorPortal({ garage: passagePose(), world: ride.departureAnchor(distanceM()) });
      cadence = new RestCadence();
      lastDraw = 0;
      underlay.show();
      draw();
      raf = requestAnimationFrame(rest);
    },
    hide: () => {
      stop();
      underlay.hide();
      riderOut = false;
      g.view()?.setRiderHidden(false);
      // La route reprend sa densité et sa poursuite : l'écran Sortie ne doit rien garder de la porte.
      w.rideViews.view?.endDeparture();
      w.rideViews.view?.snapCamera();
    },
    // Le passage : la route cesse de suivre le garage, la Sortie s'affiche pour de bon sous la même image.
    pass: () => {
      stop();
      riderOut = false;
      // Le routeur ne montre la Sortie qu'à `hashchange`, à la tâche suivante : la route reste dessous jusque-là, sinon une
      // image sans elle s'affiche. Écoute posée après la sienne (screens.ts).
      addEventListener('hashchange', () => underlay.clear(), { once: true });
      w.router.go('sortie');
    },
  });

  g.frameHooks.add(() => {
    door.tick();
    if (zoomed()) return;
    // Caméra immobile : une marche ou la porte qui bouge ne changent rien à la route, la boucle de repos s'en charge.
    // Sans cette boucle (rendu logiciel, mouvements réduits), chaque image du garage la redessine.
    if (!still() && g.stage.frame?.chase === 0) return;
    const now = performance.now();
    cadence.drew(now);
    draw(now);
  });

  let course: string = w.home.selectedCourseId();
  const shown = w.courseShown;
  w.courseShown = (c: CourseDef) => {
    shown?.(c);
    if (c.id === course || !WORLDS.course(c.id)) return;
    course = c.id;
    if (!riding()) door.change();
  };
  // Autre monde : la vue ne se refait qu'une fois le rideau en bas.
  const sync = w.syncViewWorld;
  w.syncViewWorld = () => door.defer(sync);
  for (const lost of ['rebuilding', 'lost'] as const) w.rideViews.on(lost, () => door.invalidate());

  return door;
}
