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
  /** Le départ se joue (« Rouler » touché) : la route s'anime, sinon elle reste l'image fixe qu'on voit par la porte. */
  const departing = () => !!g.stage.frame?.exitDoor;
  /** Le cadrage de la route la dernière fois qu'elle a été dessinée : s'il change, la porte ne montre plus la bonne partie. */
  let drawnWith: ReturnType<GarageView['cameraFrame']> | undefined;

  const draw = (now = performance.now()) => {
    const view = g.view();
    const frame = g.stage.frame;
    const ride = w.rideViews.view;
    if (!portal || !view || !frame || !ride) return;
    const dtS = lastDraw ? (now - lastDraw) / 1000 : 1 / 60;
    lastDraw = now;
    drawnWith = view.cameraFrame();
    underlay.warp(undefined);
    const r = portal.frame(frame, drawnWith, frame.speed > 0 ? DOOR_CADENCE_RPM : 0);
    ride.drawDeparture(r.ride, dtS, view.doorOpening());
    if (r.riderOut !== riderOut) view.setRiderHidden((riderOut = r.riderOut));
  };

  /** Tant que l'utilisateur ne commence pas sa sortie, rien ne se redessine derrière la porte ; le départ, lui, la dessine à 30 par seconde. */
  const rest = (now: number) => {
    raf = requestAnimationFrame(rest);
    if (!still() && departing() && cadence.due(now, true)) draw(now);
  };

  /**
   * La fenêtre change de taille (la porte s'ouvre ailleurs), ou le canevas de la route seul (un pixel d'arrondi quand la
   * section s'affiche) : il est effacé ; une image, une fois tout replacé.
   */
  let resizing = 0;
  const onResize = () => {
    cancelAnimationFrame(resizing);
    resizing = requestAnimationFrame(() => (resizing = requestAnimationFrame(() => portal && draw())));
  };

  const stop = () => {
    cancelAnimationFrame(raf);
    cancelAnimationFrame(resizing);
    removeEventListener('resize', onResize);
    raf = 0;
    portal = undefined;
  };

  const door = new DoorWorld({
    worldReady: () => whenPrepared(w.rideViews),
    place: () => {
      if (riding()) return;
      w.journey.setCourse(w.rideCourseId()); // en attendant un groupe, le sien : pas le monde de l'accueil puis un autre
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
      addEventListener('resize', onResize);
      ride.onCanvasCleared = onResize;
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
    const f = g.stage.frame;
    const view = g.view();
    // La caméra avance vers la porte : la route suit le garage, image par image. Sans boucle de repos (rendu logiciel,
    // mouvements réduits), chaque image d'un départ la redessine aussi.
    if (f?.chase || (still() && f?.exitDoor)) {
      const now = performance.now();
      cadence.drew(now);
      return draw(now);
    }
    if (!portal || !view || !drawnWith || view.cameraFrame() === drawnWith) return;
    // Zoom (vestiaire, vélo, vitrine) : la porte bouge à l'écran, l'image la suit sans être redessinée.
    if (view.zoomed) underlay.warp(view.doorWarp(drawnWith));
    // Le cadrage du garage a changé hors zoom (retour d'un zoom, taille de l'écran) : une image.
    else draw();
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
