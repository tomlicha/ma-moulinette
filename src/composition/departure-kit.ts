import { GarageDeparture, PORTAL_MAX_SLOW_SHARE, PORTAL_PROBE_MS, PORTAL_SLOW_FRAME_MS, type DepartureStage, type PortalDeps, type Sport } from '../app/garage-departure';
import { DoorPortal } from '../domain/garage/door-portal';
import { passagePose } from '../domain/garage/portal';
import { RideUnderlayView } from '../ui/ride/ride-underlay-view';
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
  const door = new DoorOnWorld(w);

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
      if (door.isOpen) {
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
      door.deps(() => {
        // L'ami : sa place est figée à l'ouverture de la porte ; c'est de là que l'ancrage est pris.
        if (!friend) return;
        const pos = w.world.positionOf(friend.slot) ?? friend.pos;
        friend = { slot: friend.slot, pos };
        w.journey.placeAt(pos);
        w.syncViewWorld();
      }),
  });
  if (import.meta.env.DEV) (globalThis as { __moulinetteDeparture?: GarageDeparture }).__moulinetteDeparture = departure;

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

/** Cadence des jambes de l'avatar de la route entre le seuil et le passage, en tr/min (le garage n'en mesure pas). */
const DOOR_CADENCE_RPM = 75;
/** Les premières images de la sonde (changement de définition, tampons) ne comptent pas. */
const PROBE_WARMUP_FRAMES = 5;

/**
 * La porte du garage ouverte sur la route (docs/superpowers/specs/2026-12-08-porte-sur-le-monde-design.md) : la section
 * Sortie dessous, le garage transparent dans l'ouverture, et à chaque image du garage une image de la route avec la
 * caméra et l'avatar du garage ramenés dans le monde (`DoorPortal`, `RideView.drawDeparture`).
 */
class DoorOnWorld {
  private readonly underlay = new RideUnderlayView();
  private portal: DoorPortal | undefined;
  private unsubscribe: (() => void) | undefined;
  private lastDraw = 0;
  private handedOver = false;
  isOpen = false;

  constructor(private readonly w: Wiring) {}

  /** Ce que le relais demande, si la scène l'offre ; `freeze` fige l'ami avant l'ancrage. */
  deps(freeze: () => void): PortalDeps | undefined {
    const scene = this.w.departureStage?.portal;
    if (!scene || matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    return {
      hold: () => scene.setPortal('closed'),
      probe: () => this.probe(),
      open: () => {
        freeze();
        const ride = this.w.rideViews.view;
        if (!ride) return;
        this.portal = new DoorPortal({ garage: passagePose(), world: ride.departureAnchor() });
        this.handedOver = false;
        this.isOpen = true;
        this.underlay.show();
        scene.setPortal('open');
        this.follow();
      },
      close: () => {
        this.stop();
        this.isOpen = false;
        this.portal = undefined;
        this.underlay.hide();
        scene.setPortal('off');
        scene.setRiderHidden(false);
        // La sonde a pu dessiner la route même porte fermée : sa densité d'avant est rendue.
        this.w.rideViews.view?.endDeparture();
      },
    };
  }

  /** Le passage : la route cesse de suivre le garage, la Sortie s'affiche pour de bon sous la même image. */
  pass(): void {
    this.stop();
    this.isOpen = false;
    this.portal = undefined;
    this.w.router.go('sortie');
    this.underlay.clear();
  }

  /** Dessine la route à chaque image du garage ; au seuil, l'avatar de la route prend le relais du personnage. */
  private follow(): void {
    const scene = this.w.departureStage!.portal;
    this.lastDraw = 0;
    this.unsubscribe = scene.onFrame(() => this.draw());
    this.draw();
  }

  private draw(): void {
    const scene = this.w.departureStage?.portal;
    const last = scene?.last();
    const ride = this.w.rideViews.view;
    if (!scene || !last || !ride || !this.portal) return;
    const now = performance.now();
    const dtS = this.lastDraw ? (now - this.lastDraw) / 1000 : 1 / 60;
    this.lastDraw = now;
    const r = this.portal.frame(last.frame, last.camera, last.frame.speed > 0 ? DOOR_CADENCE_RPM : 0);
    ride.drawDeparture(r.ride, dtS);
    if (r.riderOut && !this.handedOver) {
      this.handedOver = true;
      scene.setRiderHidden(true);
    }
  }

  private stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
  }

  /** Les deux scènes ensemble, porte fermée : l'appareil tient-il ? (mesure du 8/12, docs/performance.md) */
  private probe(): Promise<boolean> {
    const scene = this.w.departureStage?.portal;
    const ride = this.w.rideViews.view;
    if (!scene || !ride) return Promise.resolve(false);
    const portal = new DoorPortal({ garage: passagePose(), world: ride.departureAnchor() });
    return new Promise<boolean>((resolve) => {
      const times: number[] = [];
      let last = 0;
      const start = performance.now();
      const loop = (now: number) => {
        if (last) times.push(now - last);
        last = now;
        const l = scene.last();
        if (l) ride.drawDeparture(portal.frame(l.frame, l.camera, 0).ride, (times.at(-1) ?? 16) / 1000);
        if (now - start < PORTAL_PROBE_MS) return void requestAnimationFrame(loop);
        const kept = times.slice(PROBE_WARMUP_FRAMES);
        const slow = kept.filter((t) => t > PORTAL_SLOW_FRAME_MS).length;
        resolve(kept.length >= 5 && slow <= Math.max(1, Math.floor(kept.length * PORTAL_MAX_SLOW_SHARE)));
      };
      requestAnimationFrame(loop);
    });
  }
}
