import { AutoStart } from '../app/auto-start';
import { TodayChoice } from '../app/today-choice';
import { BlockLibrary } from '../domain/workout/block-library';
import { ManualControl } from '../app/manual-control';
import { WorkoutCatalog } from '../app/workout-catalog';
import { HomeWorkoutsView } from '../ui/home/home-workouts-view';
import { datedCard, workoutCard } from '../ui/home/home-workouts-model';
import { WorkoutControlsView } from '../ui/ride/workout-controls-view';
import { WorkoutLibrary } from '../domain/workout/library';
import { WorkoutSession } from '../app/workout-session';
import { formatDuration } from '../ui/shared/duration';
import { lazyWorkoutEditor } from '../ui/editor/lazy-editor';
import { garminStatus, sendToGarmin } from '../infra/net/garmin';
import { intervalsStatus } from '../infra/net/intervals-status';
import { nolioStatus } from '../infra/net/nolio-status';
import { scaleFor } from '../domain/workout/scale';
import { localDay } from '../domain/workout/plan-return';
import { weekDate } from '../domain/workout/schedule-labels';
import { planNotes } from '../domain/workout/today-choice';
import type { Sport } from '../domain/workout/model';
import type { BlockReason } from '../ui/shared/blocked';
import { needRunDevice } from '../ui/ride/trainer-reasons';
import type { Wiring } from './wiring';

export function composeWorkout(w: Wiring): void {
  w.refreshWorkoutButtons = refreshWorkoutButtons;
  w.refreshWorkoutChoices = refreshWorkoutChoices;
  w.chooseWorkout = chooseWorkout;
  w.pickWorkout = pickWorkout;
  w.planNotes = planLines;
  w.ftpChanged = ftpChanged;

  const fmtTime = (s: number) => formatDuration(Math.floor(s));
  /** Allure au seuil du coureur à pied (écran « Zones de course »). */
  const thresholdPace = () => w.settings.runPace();
  /** Le sport du garage, dans le vocabulaire des séances. */
  const sport = (): Sport => (w.devicesView.sport === 'run' ? 'run' : 'ride');
  let shownSport: Sport | undefined;

  /** La séance structurée : la séance choisie, son déroulement et la consigne ERG qu'elle impose au trainer. */
  const workoutSession = new WorkoutSession({
    trainer: w.trainerCtl,
    ftpW: () => w.readFtp(),
    rideActive: () => w.rideSession.active,
    manualGradePct: () => w.rideControls.manualGradePct,
    log: w.log,
    // Une séance de course avance avec la course : son temps et sa distance (docs/design/course-a-pied.md).
    run: () => {
      const live = w.runLive();
      return live ? { distanceM: live.frame.snapshot.distanceM } : undefined;
    },
    thresholdPace,
  });
  w.workoutSession = workoutSession;

  /** Démarrage au premier coup de pédale, sur l'écran Sortie (app/auto-start.ts). */
  const autoStart = new AutoStart({
    rideSession: w.rideSession,
    workoutSession,
    trainer: w.trainerCtl,
    rideScreenOpen: () => w.router.current() === 'sortie',
    // En attendant le départ d'un groupe, le coup de pédale et « Rouler » lancent une sortie libre, pour s'échauffer.
    workoutBlocked: () => w.group?.pending === true || workoutStartBlock() !== undefined,
    startWorkout: () => startWorkout(),
    startRide: () => w.startRide(),
    log: w.log,
  });
  w.autoStart = autoStart;

  /** La colonne des séances de l'accueil : filtres, liste, détail du choix (home-workouts-view.ts). */
  const homeWorkouts = new HomeWorkoutsView({
    // Choisie à la main sur l'accueil : « Rouler » la lance, même si une sortie libre roule déjà.
    choose: (value) => {
      pickWorkout(value);
      if (value) autoStart.armChoice();
    },
    // Du garage à la route, comme « Rouler ».
    startFromHome: () => w.departure.start(startWorkout),
  });
  w.homeWorkouts = homeWorkouts;

  /** Les commandes de la séance : démarrage, pause, palier, intensité (workout-controls-view.ts). */
  const workoutControls = new WorkoutControlsView({
    start: () => startWorkout(),
    togglePause: () => workoutSession.togglePause(),
    skip: () => workoutSession.skip(),
    stop: () => workoutSession.stop(),
    adjustIntensity: (delta) => workoutSession.adjustIntensity(delta),
    keysActive: () => workoutSession.running && w.router.current() === 'sortie' && !document.querySelector('dialog[open]'),
  });
  w.workoutControls = workoutControls;

  /** ERG et pente demandés à la main, selon ce qui tourne (app/manual-control.ts). */
  const manual = new ManualControl({ trainer: w.trainerCtl, rideSession: w.rideSession, workoutSession, log: w.log });
  w.manual = manual;

  /** Appelé par l'écran Séances quand « Rouler » doit se remettre à jour (affecté une fois l'éditeur créé). */
  // Affecté plus bas, une fois l'éditeur créé : lu avant par des fonctions déjà déclarées.
  // eslint-disable-next-line prefer-const
  let refreshEditorRide: (() => void) | undefined;

  /**
   * Ce qui empêche de démarrer une séance, hors le choix de la séance : séance déjà en cours, trainer absent ou sans ERG ;
   * en course à pied, ni tapis ni capteur de foulée (le coureur règle sa bande : pas besoin de la piloter).
   */
  function workoutStartBlock(): string | BlockReason | undefined {
    const canErg = w.trainerCtl.canErg;
    if (workoutSession.running) return 'La séance est déjà en cours.';
    if (sport() === 'run') {
      return w.runDeviceConnected() || w.runActive() ? undefined : needRunDevice(() => w.router.go('appareils'));
    }
    return workoutSession.running
      ? 'La séance est déjà en cours.'
      : !w.trainerCtl.connected
        ? w.needTrainer('La séance pilote la résistance de ton home trainer : connecte-le d’abord.')
        : !canErg
          ? w.noControl('mode ERG')
          : undefined;
  }

  function refreshWorkoutButtons() {
    // Le garage a changé de sport : l'accueil et l'écran Séances proposent les séances de l'autre sport.
    if (shownSport !== undefined && shownSport !== sport() && !workoutSession.running) {
      shownSport = sport();
      refreshWorkoutChoices();
      if (workoutSession.workout && (workoutSession.workout.sport ?? 'ride') !== sport()) chooseWorkout('');
      editor.refresh();
    }
    shownSport ??= sport();
    const { runner, workout } = workoutSession;
    const startReason = !workout && !runner ? 'Choisis d’abord une séance dans la liste.' : workoutStartBlock();
    workoutControls.render({ running: !!runner, paused: workoutSession.paused, startReason, locked: workoutSession.synced });
    homeWorkouts.setStartBlock(startReason);
    refreshEditorRide?.();
  }

  /** « avec Sweet spot 2×20 · 50 min en ERG », sous le parcours dans « Ta sortie » de l'accueil ; « avec 5 × 1 000 m · 54 min » en course. */
  function showTripLine() {
    const wo = workoutSession.workout;
    const min = wo ? Math.max(1, Math.round(wo.steps.reduce((t, s) => t + s.durationS, 0) / 60)) : 0;
    const run = sport() === 'run';
    const lead = wo && planLines().today ? 'Prévu aujourd’hui : ' : 'avec ';
    w.home?.setWorkoutLine(wo ? `${lead}${wo.name} · ${min} min${wo.sport === 'run' ? '' : ' en ERG'}` : run ? 'course libre, sans consigne' : 'sortie libre, sans consigne');
    w.tripChanged?.();
  }

  /** Les séances que l'on peut choisir (les nôtres, puis les modèles livrés), présentées pour la FTP du coureur. */
  function refreshWorkoutChoices() {
    todayChoice.apply(sport()); // la séance du jour avant la liste, qui garde la séance choisie
    const { mine, samples } = catalog.choices(sport(), homeWorkouts.choice);
    const cards = [...mine, ...samples].flatMap((c) => {
      const wo = catalog.resolve(c.value);
      return wo ? [datedCard(workoutCard(c.value, wo, scaleFor(wo.sport, w.readFtp(), thresholdPace())), c.when, c.mark)] : [];
    });
    homeWorkouts.showCards(cards);
    showTripLine();
  }

  function chooseWorkout(value: string) {
    if (workoutSession.running) {
      w.log("séance en cours : l'arrêter avant d'en choisir une autre");
      return;
    }
    homeWorkouts.setChoice(value);
    const chosen = value ? catalog.resolve(value) : undefined;
    workoutSession.select(chosen);
    workoutControls.showWorkoutName(chosen);
    showTripLine();
    if (!chosen) {
      refreshWorkoutButtons();
      return;
    }
    autoStart.arm();
    for (const x of chosen.warnings) w.log(`séance : ${x}`);
    const total = chosen.steps.reduce((t, s) => t + s.durationS, 0);
    refreshWorkoutButtons();
    w.log(`séance choisie : ${chosen.name} (${chosen.steps.length} paliers, ${fmtTime(total)})`);
  }

  /** Choisie par le cycliste : son choix tient jusqu'au lendemain (app/today-choice.ts). */
  function pickWorkout(value: string) {
    if (!workoutSession.running) todayChoice.keep(sport(), value);
    chooseWorkout(value);
  }

  /** Ce que le tableau et « Ta sortie » disent de l'agenda. */
  function planLines(): { today: boolean; next: string | undefined } {
    const notes = planNotes(library.list(), sport(), localDay(Date.now()), homeWorkouts.choice);
    return { today: notes.today, next: notes.next && `puis ${weekDate(notes.next.day)} : ${notes.next.name}` };
  }

  // L'état de la séance est affiché par le HUD (palier, profil, curseur, message) ; ici, seules les portes 3D des paliers à venir.
  workoutSession.on('state', () => {
    // Portes des paliers à venir, dans la scène 3D (docs/design/hud.md) : seulement en séance, sortie en cours.
    w.rideViews.view?.setGates(workoutSession, w.rideSession, w.runLive());
  });

  workoutSession.on('changed', refreshWorkoutButtons);

  workoutSession.on('intensity', (fraction) => workoutControls.showIntensity(fraction));

  workoutSession.on('started', (name) => w.exporter.onWorkoutStarted(name));

  workoutSession.on('stepped', (targetW, stepIndex) => w.exporter.onWorkoutState(targetW, stepIndex));

  workoutSession.on('autopause', (paused) => w.exporter.onWorkoutAutoPause(paused));

  workoutSession.on('completing', () => w.exporter.onWorkoutFinished());

   // l'export s'arrêtera à la fin du dernier palier (app/ride-export.ts)
  workoutSession.on('ended', ({ completed }) => {
    if (completed) w.offerRecap(completed);
  });

  function startWorkout() {
    if (!workoutSession.workout) return;
    autoStart.disarm();
    if (workoutSession.workout.sport === 'run') {
      // Séance de course : la course part (si elle ne tourne pas déjà) et la séance démarre à la première foulée.
      void (w.runActive() ? Promise.resolve() : w.startRun()).then(() => workoutSession.start(undefined, true));
      return;
    }
    // La séance se roule sur le parcours : sans sortie en cours, le cycliste resterait immobile dans la vue.
    if (!w.rideSession.active && w.trainerCtl.connected) w.startRide();
    // Le HUD et l'ERG sont prêts, mais le temps de séance ne compte qu'au premier coup de pédale.
    workoutSession.start(undefined, true);
  }

  /** La FTP a changé (ici ou sur un autre appareil) : séance en cours, profil et éditeur suivent. */
  function ftpChanged() {
    workoutSession.setFtp(w.readFtp());
    refreshWorkoutChoices();
    editor.refresh();
  }

  // --- Écrans, appareils connus et reconnexion au lancement ---

  const library = new WorkoutLibrary(w.prefs, undefined, w.syncJournal);
  w.library = library;

  const blockLibrary = new BlockLibrary(w.prefs, undefined, w.syncJournal);
  w.blockLibrary = blockLibrary;

  /** Les séances que l'on peut choisir pour rouler : les nôtres et les modèles (app/workout-catalog.ts). */
  const catalog = new WorkoutCatalog({ library, log: w.log });
  w.catalog = catalog;

  /** La séance choisie d'office : le choix fait à la main ce jour, sinon la séance prévue aujourd'hui. */
  const todayChoice = new TodayChoice({
    store: w.prefs,
    sessions: () => library.list(),
    resolves: (value) => !!catalog.resolve(value),
    today: () => localDay(Date.now()),
    current: () => homeWorkouts.choice,
    // Rien ne change sous les roues, ni sur l'écran Sortie, où un coup de pédale ferait partir la séance.
    busy: () =>
      w.rideSession.active || w.runActive() || workoutSession.running || !!w.group?.group || (w.departure !== undefined && w.departure.phase !== 'idle') || w.router?.current() === 'sortie',
    select: chooseWorkout,
  });
  w.todayChoice = todayChoice;

  /** L'éditeur de la page Séances, chargé à la première arrivée sur l'écran (ui/editor/lazy-editor.ts). */
  const editor = lazyWorkoutEditor({
    library,
    blocks: blockLibrary,
    readFtp: w.readFtp,
    thresholdPace,
    sport,
    garmin: { port: { status: garminStatus, send: sendToGarmin } },
    intervals: { status: intervalsStatus, send: (input) => import('../infra/net/intervals').then((m) => m.sendToIntervals(input)) },
    nolio: { status: nolioStatus, send: (input) => import('../infra/net/nolio').then((m) => m.sendToNolio(input)) },
    log: w.log,
    onLibraryChange: refreshWorkoutChoices,
    currentChoice: () => homeWorkouts.choice,
    // Pendant une séance, le choix reste celui de la séance en cours : on ne le change pas en parcourant la bibliothèque.
    onFocus: (key, byHand) => {
      if (workoutSession.running) return;
      if (byHand) pickWorkout(key);
      else chooseWorkout(key);
    },
    onRide: (key) => {
      w.router.go('sortie');
      pickWorkout(key);
      startWorkout();
    },
    rideBlock: workoutStartBlock,
  });
  w.editor = editor;

  refreshEditorRide = editor.refreshRide;

  // Application restée ouverte d'un jour à l'autre : au retour, les séances planifiées se rangent à la date du jour.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || workoutSession.running) return;
    refreshWorkoutChoices();
    editor.libraryChanged();
  });
  // De retour à l'accueil (une sortie finie, un autre écran) : la séance du jour reprend sa place.
  const homeView = document.querySelector<HTMLElement>('[data-view="accueil"]')!;
  new MutationObserver(() => {
    if (!homeView.hidden && !workoutSession.running) refreshWorkoutChoices();
  }).observe(homeView, { attributes: true, attributeFilter: ['hidden'] });

  refreshWorkoutChoices();
}
