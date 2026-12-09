import { GarageDeparture, type DepartureStage, type Sport } from '../app/garage-departure';
import type { DoorOnWorld } from './door-on-world';
import { whenPrepared } from '../app/view-prepared';
import { isStroke } from '../app/auto-start';
import type { NetPosition } from '../domain/course/track';
import { DepartureBarView, DepartureWhiteView } from '../ui/home/departure-view';
import { followEndText } from '../ui/ride/follow-view';
import type { Wiring } from './wiring';

/**
 * « Rouler » : du garage à la route, sans changer d'écran (docs/superpowers/specs/2026-12-08-garage-vers-sortie-design.md).
 * Le relais (`GarageDeparture`) attend le monde et le premier coup de pédale, le garage (garage-kit.ts) joue le trajet,
 * le calque blanc couvre le passage sur l'écran Sortie. Chargé à part (budget du lancement), par departure.ts.
 */
export function composeDepartureKit(w: Wiring): GarageDeparture {
  const white = new DepartureWhiteView();
  /** L'ami rejoint depuis la porte, une fois d'accord : on repart derrière lui au moment du blanc. */
  let friend: { slot: number; pos: NetPosition } | undefined;
  const bar = new DepartureBarView(() => departure.cancel());
  const home = document.querySelector<HTMLElement>('.home');
  /** La porte ouverte sur la route : la route se dessine dessous à chaque image du garage, jusqu'au passage. */
  let door: DoorOnWorld | undefined;
  // Chargée à part, juste après le lancement ; tant qu'elle n'est pas là, le départ passe par le blanc.
  void import('./door-on-world').then((m) => {
    door = new m.DoorOnWorld(w);
    if (import.meta.env.DEV) (globalThis as { __moulinetteUnderlay?: unknown }).__moulinetteUnderlay = m.devUnderlay();
  });

  const departure = new GarageDeparture({
    setTimer: (cb, ms) => setTimeout(cb, ms),
    clearTimer: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
    sport: () => (w.devicesView.sport === 'run' ? 'run' : 'bike'),
    hurryWorld: () => w.rideViews.hurry(),
    // Départ annulé : la construction repasse derrière l'interface ; le monde de l'ami, s'il était fixé, rend sa place.
    calmWorld: () => {
      w.rideViews.calm();
      if (!friend) return;
      friend = undefined;
      w.journey.setCourse(w.home.selectedCourseId());
      w.syncViewWorld();
    },
    worldReady: () => whenPrepared(w.rideViews),
    watchFirstStroke: (sport, cb) => watchFirstStroke(w, sport, cb),
    stage: () => stageFor(w),
    white,
    showLine: (line) => {
      bar.show(line);
      // Il part : l'interface de l'accueil s'efface, seule l'image reste.
      home?.toggleAttribute('data-leaving', line.kind === 'going');
    },
    enterRide: () => {
      if (door?.isOpen) {
        // Le passage : la route est déjà à l'écran, à la même place ; on change d'écran dessous, sans rien reposer.
        door.pass();
        const f = friend;
        friend = undefined;
        // L'ami : depuis la place figée à l'ouverture de la porte (spec), le suivi collé rattrape l'écart.
        if (f) w.startRideBehind(f.pos);
        else w.startRide();
        w.rideViews.view?.endDeparture();
        return;
      }
      w.router.go('sortie');
      const f = friend;
      friend = undefined;
      // L'ami a avancé depuis son accord : sa position se relit maintenant.
      if (f) w.startRideBehind(w.world.positionOf(f.slot) ?? f.pos);
      else w.startRide();
      w.rideViews.view?.snapCamera();
    },
    firstFrame: () => w.rideViews.view?.firstFrame ?? new Promise<void>(() => {}),
    requestFriend: (slot, name) => w.follow.request(slot, name, 'garage'),
    cancelFriend: () => w.follow.stop('manual'),
    portal: () =>
      door?.deps(() => {
        // L'ami : sa place est figée à l'ouverture de la porte ; c'est de là que l'ancrage est pris.
        if (!friend) return;
        const pos = w.world.positionOf(friend.slot) ?? friend.pos;
        friend = { slot: friend.slot, pos };
        w.journey.placeAt(pos);
        w.syncViewWorld();
      }),
  });
  if (import.meta.env.DEV) {
    (globalThis as { __moulinetteDeparture?: GarageDeparture }).__moulinetteDeparture = departure;
  }

  // L'ami demandé depuis la porte : à son accord, son monde est fixé tout de suite, c'est lui qui se construit.
  w.follow.on('started', ({ slot, pos, mode }) => {
    if (mode !== 'garage') return;
    // Accord arrivé après l'annulation : on ne le suit pas.
    if (departure.phase !== 'asking') return w.follow.stop('manual');
    w.journey.setCourse(w.home.selectedCourseId());
    w.journey.placeAt(pos);
    w.syncViewWorld();
    friend = { slot, pos };
    departure.friendAccepted();
  });
  // Refus, ou ami parti pendant l'attente : retour au mur, la ligne dit pourquoi (sans effet hors attente).
  w.follow.on('ended', (reason, name) => departure.friendGone(followEndText(reason, name)));

  // Le trainer (ou le tapis, le capteur de foulée) lâche pendant l'attente : le coup de pédale ne viendra pas.
  w.devices.on('changed', () => {
    const p = departure.phase;
    if (p !== 'walking' && p !== 'waiting') return;
    if (w.devicesView.sport === 'run') {
      if (!w.runDeviceConnected()) departure.cancel('Tapis déconnecté.');
    } else if (!w.trainerCtl.connected) departure.cancel('Home trainer déconnecté.');
  });
  return departure;
}

/** Le garage animé, s'il est là : en partant, il reçoit d'abord la pose de départ de la caméra de la route. */
function stageFor(w: Wiring): DepartureStage | undefined {
  const s = w.departureStage;
  if (!s) return undefined;
  return {
    get animated() {
      return s.animated;
    },
    depart: (sport) => s.depart(sport),
    go: () => {
      s.setChase(w.rideViews.view?.departurePose());
      return s.go();
    },
    cancelDepart: () => s.cancelDepart(),
  };
}

/** Le premier coup de pédale (trainer), ou la première foulée (tapis, chargée à part avec ses capteurs). */
function watchFirstStroke(w: Wiring, sport: Sport, cb: () => void): () => void {
  // Le même coup de pédale que le départ automatique de l'écran Sortie (app/auto-start.ts), sans rien démarrer.
  if (sport === 'bike') {
    const off = w.hub.on('measurement', (m) => {
      if (!isStroke(m)) return;
      off();
      cb();
    });
    return off;
  }
  let stop: (() => void) | undefined;
  let stopped = false;
  void Promise.all([import('../app/first-stride'), w.runSensors()]).then(([m, sensors]) => {
    if (stopped) return;
    stop = new m.FirstStride({
      reading: () => sensors.reading(),
      setInterval: (fn, ms) => setInterval(fn, ms),
      clearInterval: (id) => clearInterval(id as ReturnType<typeof setInterval>),
    }).watch(cb);
  });
  return () => {
    stopped = true;
    stop?.();
  };
}
