import { tr } from '../shared/i18n/tr';
import { GarageDeparture, type DepartureStage, type Sport } from '../app/garage-departure';
import { whenPrepared } from '../app/view-prepared';
import { isStroke } from '../app/auto-start';
import type { NetPosition } from '../domain/course/track';
import { DepartureBarView, DepartureWhiteView } from '../ui/home/departure-view';
import { followEndText } from '../ui/ride/follow-view';
import { StartPromptView } from '../ui/ride/start-prompt-view';
import { followSport } from './sport-follow';
import type { Wiring } from './wiring';

/**
 * « Rouler » : du garage à la route, sans changer d'écran (docs/superpowers/specs/2026-12-09-depart-sur-la-route-design.md).
 * Le relais (`GarageDeparture`) attend le monde, le garage (garage-kit.ts) joue le trajet jusqu'au départ du parcours,
 * puis, sur l'écran Sortie, le relais attend le premier coup de pédale. Chargé à part (budget du lancement), par departure.ts.
 */
export function composeDepartureKit(w: Wiring): GarageDeparture {
  const white = new DepartureWhiteView();
  /** L'ami rejoint depuis la porte, une fois d'accord : on l'attend derrière sa place au départ. */
  let friend: { slot: number; pos: NetPosition } | undefined;
  /** La place derrière laquelle ce départ-ci partira ; `undefined` : au départ du parcours. */
  let behind: NetPosition | undefined;
  const prompt = new StartPromptView();
  const bar = new DepartureBarView(() => departure.cancel());
  const home = document.querySelector<HTMLElement>('.home');

  const departure = new GarageDeparture({
    riding: () => w.rideSession.active || w.runActive(),
    resumeRide: () => w.router.go('sortie'),
    setTimer: (cb, ms) => setTimeout(cb, ms),
    clearTimer: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
    sport: () => (w.devicesView.sport === 'run' ? 'run' : 'bike'),
    hurryWorld: () => {
      // Sans ami : le trajet repart du départ du parcours, pas de là où la sortie d'avant s'est arrêtée (le garage s'y ancre).
      if (!friend && !w.rideSession.active && !w.runActive()) {
        w.journey.setCourse(w.rideCourseId());
        w.syncViewWorld();
      }
      w.rideViews.hurry();
    },
    // Départ annulé : la construction repasse derrière l'interface ; le monde de l'ami, s'il était fixé, rend sa place.
    calmWorld: () => {
      w.rideViews.calm();
      if (!friend) return;
      friend = undefined;
      if (w.doorWorld) return w.doorWorld.change();
      w.journey.setCourse(w.home.selectedCourseId());
      w.syncViewWorld();
    },
    worldReady: () => whenPrepared(w.rideViews),
    watchFirstStroke: (sport, cb) => watchFirstStroke(w, sport, cb),
    stage: () => stageFor(w),
    white,
    showLine: (line) => {
      bar.show(line);
      // Il part : l'interface de l'accueil s'efface, seule l'image reste. Une fois l'écran Sortie demandé, elle reste
      // effacée : le routeur n'a pas encore caché l'accueil, elle reparaîtrait le temps d'une image.
      if (line.kind === 'going') home?.setAttribute('data-leaving', '');
      else if (w.router.current() !== 'sortie') home?.removeAttribute('data-leaving');
    },
    showRoad: (through) => {
      const f = friend;
      friend = undefined;
      // L'ami : par la porte, sa place est celle figée à l'ouverture ; sinon il a avancé depuis son accord, elle se relit.
      behind = f && (through ? f.pos : (w.world.positionOf(f.slot) ?? f.pos));
      if (through && w.doorWorld?.isOpen) {
        // Le passage : la route est déjà à l'écran, à la même place ; on change d'écran dessous, sans rien reposer.
        w.doorWorld.pass();
        w.rideViews.view?.setGrounded(true);
        w.rideViews.view?.endDeparture();
        return;
      }
      w.router.go('sortie');
      if (behind) {
        w.journey.placeAt(behind);
        w.syncViewWorld();
      }
      w.rideViews.view?.setGrounded(true);
      w.rideViews.view?.snapCamera();
    },
    startRide: (workout) => {
      w.rideViews.view?.setGrounded(false);
      // La séance lance elle-même la sortie (ou la course) qui la porte, si elle ne tourne pas déjà.
      if (workout && w.workoutSession.workout) return workout();
      if (w.rideSession.active || w.runActive()) return;
      // Une séance au tableau : « Rouler » la lance. Derrière un ami, on roule avec lui.
      if (!behind && w.autoStart.startChosen()) return;
      if (behind) w.startRideBehind(behind);
      else w.startRide();
    },
    // Le routeur n'arme qu'au `hashchange`, mais l'écran compte déjà comme ouvert : désarmé tout de suite ici, et encore
    // après le routeur (plus bas).
    holdAutoStart: () => w.autoStart.disarm(),
    showStartPrompt: (sport) => {
      prompt.show(sport, !behind && !!w.autoStart.pending(true));
      // L'attente finie, de quelque façon que ce soit : le pied revient sur la pédale.
      if (!sport) w.rideViews.view?.setGrounded(false);
    },
    firstFrame: () => w.rideViews.view?.firstFrame ?? new Promise<void>(() => {}),
    requestFriend: (slot, name) => w.follow.request(slot, name, 'garage'),
    cancelFriend: () => w.follow.stop('manual'),
    door: () => w.doorWorld,
  });
  if (import.meta.env.DEV) {
    (globalThis as { __moulinetteDeparture?: GarageDeparture }).__moulinetteDeparture = departure;
  }

  // L'ami demandé depuis la porte : à son accord, son monde est fixé tout de suite, c'est lui qui se construit.
  w.follow.on('started', ({ slot, pos, mode }) => {
    if (mode !== 'garage') return;
    // Accord arrivé après l'annulation : on ne le suit pas.
    if (departure.phase !== 'asking') return w.follow.stop('manual');
    friend = { slot, pos };
    // Sa place est lue quand la porte est en bas : c'est de là que l'ancrage est pris.
    const place = () => {
      if (!friend) return;
      friend = { slot, pos: w.world.positionOf(slot) ?? friend.pos };
      w.journey.setCourse(w.home.selectedCourseId());
      w.journey.placeAt(friend.pos);
      w.syncViewWorld();
    };
    if (w.doorWorld) w.doorWorld.change(place);
    else place();
    departure.friendAccepted();
  });
  // Refus, ou ami parti pendant l'attente : retour au mur, la ligne dit pourquoi (sans effet hors attente).
  w.follow.on('ended', (reason, name) => departure.friendGone(followEndText(reason, name)));

  // Le trainer (ou le tapis, le capteur de foulée) lâche pendant l'attente : le coup de pédale ne viendra pas.
  w.devices.on('changed', () => {
    const p = departure.phase;
    if (p !== 'walking' && p !== 'waiting') return;
    if (w.devicesView.sport === 'run') {
      if (!w.runDeviceConnected()) departure.cancel(tr('Tapis déconnecté.'));
    } else if (!w.trainerCtl.connected) departure.cancel(tr('Home trainer déconnecté.'));
  });
  // La sortie démarrée à la main (ou par une séance, ou le groupe) : le départ n'attend plus.
  w.rideSession.on('started', () => departure.roadOver());
  // La course n'a pas de tel signal avant d'être chargée : on suit son départ ici (le lancement n'en porte rien, budget).
  const startRun = w.startRun;
  w.startRun = async () => {
    await startRun();
    if (w.runActive()) departure.roadOver();
  };
  // Écoute posée après celle du routeur, qui vient d'armer le démarrage automatique : pendant l'attente au départ, c'est
  // le relais qui guette le coup de pédale (« Rouler » ne lance pas la séance chargée). Un autre écran : plus d'attente.
  addEventListener('hashchange', () => {
    if (w.router.current() !== 'sortie') {
      home?.removeAttribute('data-leaving');
      return departure.leftRoad();
    }
    if (departure.phase === 'white' || departure.phase === 'road') w.autoStart.disarm();
  });
  // Vue refaite (GPU perdu) pendant l'attente : le coureur y est encore pied à terre.
  w.rideViews.on('ready', (v) => v.setGrounded(departure.phase === 'road'));
  followSport(w); // le sport suit l'appareil qu'on connecte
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
