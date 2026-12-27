import { isChristmasSeason } from '../domain/season/christmas';
import type { NetPosition } from '../domain/course/track';
import { WORLDS } from '../domain/course/courses/worlds';
import { GearsView } from '../ui/ride/gears-view';
import { Journey } from '../domain/sim/journey';
import type { CogDiagnostics } from '../app/cog-diagnostics';
import { RideControlsView } from '../ui/ride/ride-controls-view';
import { RideSession } from '../app/ride-session';
import { RideViewLoader } from '../app/ride-view-loader';
import { warmUpCourseId, warmUpRecordedM } from '../app/warm-up';
import { ShiftControllers } from '../app/shift-controllers';
import { VirtualGearbox } from '../app/virtual-gearbox';
import { webBluetoothAvailable } from '../infra/sensors/ble/gatt-device';
import { ClickLostView } from '../ui/ride/click-lost-view';
import { CogView } from '../ui/devices/cog-view';
import { recallShifters, ShifterRegistry } from '../infra/sensors/shifter-registry';
import { byId as $ } from '../ui/shared/dom';
import { figureOf } from '../domain/progress/wardrobe/saved';
import type { Wiring } from './wiring';

export function composeRide(w: Wiring): void {
  w.startRide = startRide;
  w.startRideBehind = startRideBehind;
  w.stopRide = stopRide;
  // En attendant le départ d'un groupe, on s'échauffe sur son parcours, dans la même activité (app/warm-up.ts).
  w.rideCourseId = () => warmUpCourseId(w.group, w.home.selectedCourseId());
  w.carriedRecordedM = () => warmUpRecordedM(w.group, () => w.exporter.carriedM());

  /**
   * Le trajet de la page, sur tous les mondes réunis : la simulation, la vue 3D et le HUD le partagent ; il repart du
   * départ du parcours à chaque sortie. La vue 3D, elle, ne dessine que le monde du trajet.
   */
  const journey = new Journey(WORLDS);
  w.journey = journey;
  w.leaderSlot = () => undefined;
  w.packInfo = () => undefined;
  w.ridersHere = () => w.world.riders().filter((r) => journey.world.edges.has(r.point.edgeId));

  /** La sortie virtuelle : son cycle de vie et son pas de 100 ms. Le reste de la page s'abonne à ses événements. */
  const rideSession = new RideSession({
    journey,
    readings: w.readings,
    grade: w.grade,
    trainer: w.trainerCtl,
    gearing: () => gearbox.state(),
    ftp: () => w.readFtp(),
    riders: () => w.ridersHere(),
    assist: () => w.follow.assist,
    boost: () => w.boost?.() ?? 1,
    // Un segment chronométré se roule seul : pas d'aspiration (composition/segments-kit.ts).
    solo: () => w.segmentTiming?.() ?? false,
    // Palier en roue libre : le cycliste roule comme à plat, quelle que soit la pente du parcours.
    flat: () => w.workoutSession.state?.step.kind === 'free',
  });
  w.rideSession = rideSession;

  /** Le chrono des segments (docs/design/segments.md), chargé à part (budget) ; hors ligne sans lui, pas de chrono. */
  void import('./segments-kit').then(({ createSegmentsKit }) => createSegmentsKit(w)).catch(() => {});

  /**
   * La vue 3D : construite en tâche de fond dès l'ouverture, refaite après une perte du GPU ou quand le trajet change de
   * monde. L'affichage s'y abonne plus bas.
   */
  const rideViews = new RideViewLoader({
    // Écran Sortie ouvert, ou départ du garage en cours : une construction refaite (autre monde, GPU perdu) reste pressée.
    rideScreenOpen: () => w.router.current() === 'sortie' || w.departure.phase !== 'idle',
    subject: () => journey.world,
    create: async ({ forceWebGL, background, onProgress }) => {
      const { RideView } = await import('../render/ride-view');
      return RideView.create(
        $<HTMLCanvasElement>('view'),
        journey,
        {
          onProgress,
          forceWebGL: forceWebGL || w.params.get('renderer') === 'webgl2',
          quality: w.quality,
          christmas: isChristmasSeason(new Date()),
          winter: w.winter,
          character: figureOf(w.wardrobe.current()),
          dynamicResolution: w.params.get('resolution') !== 'fixed',
          // Posé par les scénarios de bout en bout (tools/e2e/lib.cjs), en développement seulement.
          ...(import.meta.env.DEV ? { drawEveryMs: (globalThis as { __moulinetteDrawEveryMs?: number }).__moulinetteDrawEveryMs ?? 0 } : {}),
          ...(w.relief !== undefined ? { relief: w.relief } : {}),
        },
        background,
      );
    },
  });
  w.rideViews = rideViews;
  // Scénarios de bout en bout (tools/e2e/scenarios/hiver.cjs) : l'hiver de la vue 3D, en développement seulement.
  if (import.meta.env.DEV) (globalThis as { __moulinetteWinter?: () => unknown }).__moulinetteWinter = () => rideViews.view?.winterState();
  // Scénario tools/e2e/scenarios/tenue.cjs : ce que portent les autres sur la route.
  if (import.meta.env.DEV) (globalThis as { __moulinetteOthers?: () => unknown }).__moulinetteOthers = () => rideViews.view?.othersState();
  // Scénario tools/e2e/scenarios/monde.cjs : ce que le décor a semé autour du cycliste.
  if (import.meta.env.DEV) (globalThis as { __moulinetteDecor?: () => unknown }).__moulinetteDecor = () => rideViews.view?.decorState();

  w.syncViewWorld = () => rideViews.follow();
  rideViews.on('rebuilding', () => w.log(`rendu 3D : changement de monde (${journey.world.name})`));

  function startRide() {
    // Garage en course à pied : « Rouler » démarre une course (composition/run.ts).
    if (w.devicesView.sport === 'run') return void w.startRun();
    w.autoStart.disarm();
    rideSession.start(w.riderInputs.rideMassKg, w.rideCourseId(), undefined, undefined, w.carriedRecordedM());
  }

  function startRideBehind(pos: NetPosition) {
    w.autoStart.disarm();
    rideSession.start(w.riderInputs.rideMassKg, w.home.selectedCourseId(), pos, undefined, w.carriedRecordedM());
  }

  function stopRide(resetTrainer = true) {
    rideSession.stop(resetTrainer);
  }

  /** Le cycliste à l'arrêt (sortie en pause ou terminée) : la vue et la salle le voient immobile à sa place. */
  function showRiderStill(distanceM: number) {
    rideViews.view?.setState({ distanceM, speedKmh: 0, cadenceRpm: 0, powerW: 0, ftpW: 0 });
    w.world.update({ pos: journey.locate(distanceM), speedMs: 0, powerW: 0, cadenceRpm: 0, riding: false }, true);
  }

  rideSession.on('started', (massKg) => {
    w.exporter.setSport('bike');
    // Toute sortie, quel que soit son départ (accueil, coureur rejoint, séance de groupe), peut changer de monde.
    w.syncViewWorld();
    rideViews.view?.setFigure('bike');
    rideControls.showRideActive(true);
    w.riderInputs.lockMass(true);
    w.setState(w.trainerCtl.state, w.trainerCtl.name);
    w.log(`sortie virtuelle démarrée (${massKg} kg)`);
  });

  rideSession.on('tick', ({ snapshot: s, recordedM, powerW, cadenceRpm }) => {
    // La distance enregistrée peut compter des sorties précédentes : la place, elle, se lit à la distance du trajet.
    w.exporter.onRide({ ...s, distanceM: recordedM }, journey.pointAt(s.distanceM));
    rideViews.view?.setState({ distanceM: s.distanceM, speedKmh: s.speedKmh, cadenceRpm, powerW, ftpW: w.readFtp() });
    w.world.update({ pos: journey.locate(s.distanceM), speedMs: s.speedKmh / 3.6, powerW, cadenceRpm, riding: true });
  });

  // Le trajet repart ailleurs sans que la sortie s'arrête : autre monde peut-être, et la caméra ne traverse pas la carte.
  rideSession.on('relocated', () => {
    w.exporter.onRelocated();
    w.syncViewWorld();
    rideViews.view?.snapCamera();
  });

  rideSession.on('paused', (distanceM) => {
    showRiderStill(distanceM);
    w.log('trainer perdu : sortie en pause, elle reprend à la reconnexion');
  });

  rideSession.on('resumed', () => w.log('trainer reconnecté : sortie reprise'));

  rideSession.on('stopped', (distanceM) => {
    w.autoStart.disarm(); // une séance choisie mais pas encore partie ne relance pas la sortie qu'on vient d'arrêter
    showRiderStill(distanceM);
    rideControls.showRideActive(false);
    w.riderInputs.lockMass(false);
    w.applyFigure();
    w.log('sortie virtuelle arrêtée');
    w.setState(w.trainerCtl.state, w.trainerCtl.name);
  });

  /** Démarrer la sortie, ou l'arrêter : un arrêt volontaire, hors séance, fige la sortie et ouvre son récapitulatif (docs/design/recap.md). */
  function toggleRide() {
    // Une course arrêtée à la main se fige et ouvre son récapitulatif, comme une sortie.
    if (w.runActive()) {
      w.stopRun();
      w.exporter.onRideStopped();
      return w.offerRecap();
    }
    if (!rideSession.active) {
      // Une séance attend le premier coup de pédale : « Démarrer » la lance, au lieu d'une sortie libre qui la perdrait.
      if (w.departure.launch?.() || (w.router.current() === 'sortie' && w.autoStart.isArmed && w.autoStart.startChosen())) return;
      return startRide();
    }
    // Un arrêt manuel termine aussi une séance structurée, sans la déclarer « menée au bout ».
    if (w.workoutSession.running) w.workoutSession.stop('sortie arrêtée');
    stopRide();
    w.exporter.onRideStopped();
    w.offerRecap();
  }

  /** Les commandes de la sortie : démarrer, ERG, pente (ride-controls-view.ts). */
  const rideControls = new RideControlsView(
    {
      toggleRide,
      toggleErg: (targetW, gradePct) => void w.manual.toggleErg(targetW, gradePct),
      retargetErg: (targetW) => w.manual.retargetErg(targetW),
      sendGrade: (gradePct) => void w.manual.setGrade(gradePct),
    },
    () => w.router.go('appareils'),
  );
  w.rideControls = rideControls;

  /** Les vitesses virtuelles du Zwift Cog : la règle et la mémoire dans app/virtual-gearbox.ts, les boutons et le clavier dans GearsView. */
  const gearbox = new VirtualGearbox(w.prefs);

  const gearsView = new GearsView(
    {
      shifter: $('ride-gears'),
      up: $<HTMLButtonElement>('gear-up'),
      down: $<HTMLButtonElement>('gear-down'),
      out: $('gear-out'),
    },
    {
      shift: (by) => gearbox.shift(by),
      keysActive: () => gearbox.state().enabled && !w.workoutSession.running && w.router.current() === 'sortie' && !document.querySelector('dialog[open]'),
    },
  );

  gearbox.on('changed', (s, why) => {
    gearsView.render(s);
    showCog();
    // Le changement doit se sentir tout de suite : la prochaine mise à jour de la sortie renvoie la pente sans attendre.
    w.grade.setVirtualGears(s.enabled);
    if (why === 'shift') w.log(`vitesse ${s.gear} (braquet ${s.virtualRatio.toFixed(2)})`);
    else w.log(s.enabled ? `Zwift Cog : vitesses virtuelles actives, braquet réel ${s.realRatio.toFixed(2)}` : 'Zwift Cog : vitesses virtuelles coupées');
  });

  gearsView.render(gearbox.state());

  /**
   * Les pannes du Cog ne lèvent aucune erreur : app/cog-diagnostics.ts les repère et les fait partir en rapport. Chargé à
   * part (budget du lancement) ; ce qui arrive avant son chargement l'attend, dans l'ordre.
   */
  const cogKit = import('../app/cog-diagnostics').then(({ CogDiagnostics }) => (w.cog = new CogDiagnostics({
    gearing: () => gearbox.state(),
    conditions: () => ({
      rideActive: rideSession.active,
      trainerConnected: w.trainerCtl.connected,
      canSimulate: w.trainerCtl.canSimulate,
      erg: w.trainerCtl.ergActive,
      trainerGears: !!w.trainerCtl.capabilities?.virtualGears,
    }),
    log: w.log,
    flush: (reason) => w.telemetry.flush(reason),
    after: (ms, fn) => {
      const timer = setTimeout(fn, ms);
      return () => clearTimeout(timer);
    },
    now: () => Date.now(),
  })));
  const cog = (tell: (diagnostics: CogDiagnostics) => void) => void cogKit.then(tell, () => {});
  cog(() => {}); // lot introuvable (hors ligne) : pas de diagnostic, pas d'erreur non traitée
  gearbox.on('changed', (s, why) => {
    if (why === 'shift') cog((c) => c.shifted(s.gear));
  });
  w.trainerCtl.on('grade', (command) => cog((c) => c.gradeSent(command)));
  rideSession.on('started', () => cog((c) => c.rideStarted()));
  rideSession.on('stopped', () => cog((c) => c.rideStopped()));

  /** Les manettes Zwift Click : app/shift-controllers.ts les tient et les retrouve, elles se règlent au garage. */
  // Le pilote de la manette est chargé à part, dès qu'un Cog est déclaré : le lancement ne le paie pas (budget).
  let ZwiftClick: typeof import('../infra/sensors/zwift-click').ZwiftClick;
  let clickKit: Promise<void> | undefined;
  const loadClick = () => (clickKit ??= import('../infra/sensors/zwift-click').then((m) => void (ZwiftClick = m.ZwiftClick)));
  const controllers = new ShiftControllers({
    ready: loadClick,
    create: () => new ZwiftClick(),
    shift: (by) => {
      cog((c) => c.clickPressed());
      // Fenêtre du Cog ouverte : le coureur essaie sa manette.
      if (cogView.trying) cogView.flash(by);
      else gearbox.shift(by);
    },
    connected: () => {
      // Une manette branchée sans les vitesses virtuelles ne ferait rien : on les active.
      if (!gearbox.state().enabled) gearbox.setEnabled(true);
      cog((c) => c.clickConnected());
    },
    lost: () => cog((c) => c.clickLost()),
    notChosen: () => cog((c) => c.clickNotChosen()),
    log: w.log,
    memory: new ShifterRegistry(w.prefs),
    recall: recallShifters,
  });

  /** Le Cog dans le garage (cog-view.ts) et, pendant la sortie, le seul rappel d'une manette muette. */
  const cogView = new CogView(
    {
      declare: () => gearbox.setEnabled(true),
      remove: () => {
        cog((c) => c.clickDisconnected());
        void controllers.forget();
        gearbox.setEnabled(false);
      },
      setChainring: (teeth) => gearbox.setChainring(teeth),
      addClick: () => void controllers.add(),
      disconnectClick: () => {
        cog((c) => c.clickDisconnected());
        void controllers.disconnectAll();
      },
      forgetClick: () => {
        cog((c) => c.clickDisconnected());
        void controllers.forget();
      },
    },
    webBluetoothAvailable(),
  );
  const clickLost = new ClickLostView(() => void controllers.add());
  // Déclarée en fonction : `gearbox.on` ci-dessus l'appelle, mais seulement à partir d'un geste, une fois tout créé.
  function showCog() {
    const clicks = controllers.state();
    if (gearbox.state().enabled) void loadClick();
    cogView.showGear(gearbox.state(), gearbox.chainring);
    cogView.showClick(clicks);
    clickLost.render(gearbox.state().enabled && clicks.missing);
  }
  controllers.on('changed', showCog);
  showCog();

  if (gearbox.state().enabled) {
    w.grade.setVirtualGears(true);
    void controllers.reconnectKnown();
  }
}
