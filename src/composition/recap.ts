import { tr } from '../shared/i18n/tr';
import { ExportButtons, browserExportPlatform } from '../ui/ride/export-buttons';
import { RideExport } from '../app/ride-export';
import { GarminExport } from '../app/garmin-export';
import { GarminExportButton } from '../ui/ride/garmin-export-button';
import { intervalsStatus } from '../infra/net/intervals-status';
import { nolioStatus } from '../infra/net/nolio-status';
import { LOG_PLATFORMS } from '../domain/workout/log-platforms';
import { onConnectionChange } from '../ui/account/integration-events';
import { PlanProgressTracker } from '../app/plan-progress';
import { PlanReturn } from '../app/plan-return';
import { localDay } from '../domain/workout/plan-return';
import { sendActivity } from '../infra/net/activity-upload';
import { SAMPLE_WORKOUTS } from '../domain/workout/samples';
import { parseWorkout } from '../domain/workout/runner';
import { lazyRecap } from '../ui/recap/lazy-recap';
import type { RecapActions } from '../ui/recap/recap';
import { summarize, summarizeRun } from '../ui/recap/recap-model';
import { byId as $ } from '../ui/shared/dom';
import type { Workout } from '../domain/workout/model';
import type { Wiring } from './wiring';

/** Entre la fin de la séance et le récapitulatif : le temps de franchir la porte d'arrivée. */
const FINISH_CELEBRATION_MS = 4000;

export function composeRecap(w: Wiring): void {
  w.offerRecap = offerRecap;

  // Avant le routeur, qui applique l'écran courant dès sa création et ferme le récapitulatif hors de la Sortie.
  const actions: RecapActions = {
    send: (name) => exporter.sendEverywhere(name),
    pedaling: () => exporter.pedaling(),
    // En attendant un groupe, l'échauffement n'est pas fini : envoyé maintenant, la séance ferait une seconde activité.
    // Après un mode démo, rien ne part seul : une sortie simulée n'a pas à arriver sur Strava sans un geste.
    held: () => w.group?.pending === true || w.demoUsed === true,
    downloadFit: () => void exporter.downloadFit(),
    exportGarmin: () => void garminExport.run(),
    // Après un arrêt de la sortie, « Reprendre la sortie » la relance ; après une séance, elle n'a jamais cessé.
    // La sortie figée qui n'est pas partie est abandonnée : l'export suivant couvrira toute la sortie.
    onContinue: () => {
      exporter.releaseFrozen();
      // Après une course arrêtée, « Reprendre la course » la relance (« Rouler » sait que le garage est en course).
      if (exporter.current()?.sport === 'run') {
        if (!w.runActive() && w.runDeviceConnected()) w.startRide();
      } else if (!w.rideSession.active && w.trainerCtl.connected) w.startRide();
    },
    calibrate: async (km) => {
      const out = (await calibrator()).apply(km);
      // La course existe : l'étalonnage a réussi sur elle.
      return out.ok ? { ok: true, factor: out.factor, summary: summarizeRun(exporter.current()!, { thresholdPaceSPerKm: w.settings.runPace() }) } : out;
    },
    onCarriedOn: (message) => w.followNotice(message),
    onFinish: () => {
      w.stopRide();
      w.stopRun();
      w.router.go('accueil');
    },
    sendToPlan: () => void planReturn.send(),
    toggleArchive: () => planProgress.toggle(),
  };
  const recap = lazyRecap(
    () => import('../ui/recap/recap').then((m) => m.setupRecap($<HTMLDialogElement>('recap'), actions)),
    (e) => w.log(`récapitulatif : chargement impossible (${e instanceof Error ? e.message : e})`),
  );
  w.recap = recap;

  /** L'export de la sortie : enregistrement, fichier FIT, envoi à Strava. */
  const exporter = new RideExport({
    hub: w.hub, route: () => ({ name: w.journey.name, emoji: w.journey.course?.emoji }), log: w.log, platform: browserExportPlatform,
    platforms: {
      intervals: { status: intervalsStatus, upload: (fit, meta) => import('../infra/net/intervals').then((m) => m.uploadToIntervals(fit, meta)) },
      nolio: { status: nolioStatus, upload: (fit, meta) => import('../infra/net/nolio').then((m) => m.uploadToNolio(fit, meta)) },
    },
  });
  w.exporter = exporter;
  /** L'étalonnage de fin de course : la distance réelle corrige la course et pose le coefficient du profil (app/run-calibrator.ts). */
  // Chargé à la demande : seul le coureur qui étalonne en a besoin, le lancement ne le paie pas.
  let calibratorLoad: Promise<import('../app/run-calibrator').RunCalibrator> | undefined;
  const calibrator = () =>
    (calibratorLoad ??= import('../app/run-calibrator').then(
      (m) => new m.RunCalibrator({ settings: w.settings, journal: w.syncJournal, recording: exporter, log: w.log }),
    ));

  // Sortie terminée vers Garmin : Garmin n'accepte aucun envoi automatique, on télécharge le FIT et on ouvre sa page d'import.
  const garminExport = new GarminExport({
    downloadFit: () => exporter.downloadFit(),
    openPage: (url) => void window.open(url, '_blank', 'noopener'),
    log: w.log,
  });
  new GarminExportButton(exporter, $<HTMLButtonElement>('export-garmin'), () => void garminExport.run());
  /** Renvoi d'une séance venue de TrainingPeaks ou de Final Surge à sa plateforme, une fois roulée (app/plan-return.ts). */
  const planReturn = new PlanReturn({ send: sendActivity, encode: () => exporter.encodeCurrent(), log: w.log });
  planReturn.on('state', (s) => recap.showPlanReturn(s));
  /** Une séance planifiée roulée passe dans l'archive (app/plan-progress.ts). */
  const planProgress = new PlanProgressTracker({
    library: w.library,
    today: () => localDay(Date.now()),
    log: w.log,
    changed: (id, archived) => {
      // Rangée : elle n'est plus la séance choisie, l'accueil revient à la sortie libre.
      if (archived) w.todayChoice.forget(`lib:${id}`); // faite : elle n'est plus le choix du jour
      if (archived && w.homeWorkouts.choice === `lib:${id}`) w.chooseWorkout('');
      w.refreshWorkoutChoices();
      w.editor.libraryChanged();
    },
  });
  planProgress.on('state', (s) => recap.showArchive(s));
  w.workoutSession.on('state', (s) => {
    if (s) planProgress.progress(s.elapsedS);
  });
  w.workoutSession.on('ended', ({ completed }) => planProgress.finish(!!completed));

  // D'où vient la séance qui démarre : une séance de la bibliothèque importée d'une plateforme garde sa source. Une séance
  // de groupe (horloge du groupe) n'est pas celle du cycliste, même si son choix de l'accueil en est une.
  /** La séance en cours suit l'horloge d'un groupe : à sa fin, on en sort, et le récapitulatif le dit. */
  let groupRide = false;
  w.workoutSession.on('started', () => {
    groupRide = w.workoutSession.synced;
    const choice = w.homeWorkouts.choice;
    const own = !w.workoutSession.synced && choice.startsWith('lib:');
    planReturn.track(own ? w.library.get(choice.slice(4))?.source : undefined);
    planProgress.track(own ? choice.slice(4) : undefined);
  });

  // La sortie prolongée après une fin de séance ne pédale plus : le récapitulatif revient, avec toute la sortie.
  exporter.on('idle', () => offerRecap());

  // Arrêt puis 5 s de pédalage après la fin : le récapitulatif s'efface de lui-même (docs/design/recap.md).
  exporter.on('resumed', () => {
    if (!recap.open) return;
    w.log('pédalage repris : récapitulatif fermé');
    recap.dismissByPedaling();
  });

  new ExportButtons(exporter, $<HTMLButtonElement>('export-fit'), $<HTMLButtonElement>('export-strava'), {
    intervals: $<HTMLButtonElement>('export-intervals'),
    nolio: $<HTMLButtonElement>('export-nolio'),
  });
  // Un carnet vient d'être relié ou délié depuis le menu : son bouton suit sans rechargement.
  for (const id of LOG_PLATFORMS) onConnectionChange(id, () => void exporter.refreshPlatform(id));

  exporter.start();

  /** Récapitulatif de fin de sortie : après une séance menée au bout, ou une sortie arrêtée à la main. */
  function offerRecap(done?: { workout: Workout; ftpW: number }) {
    // Avant tout le reste : une séance planifiée menée au bout repart chez sa plateforme même si le récapitulatif ne s'ouvre pas.
    void planReturn.finish(!!done);
    // Séance menée au bout : on laisse d'abord passer sous la guirlande d'arrivée.
    if (done) setTimeout(showRecap, FINISH_CELEBRATION_MS, done);
    else showRecap();
  }

  function showRecap(done?: { workout: Workout; ftpW: number }) {
    const rec = exporter.current();
    if (!rec || w.router.current() !== 'sortie') return;
    const ftpW = done?.ftpW ?? w.readFtp();
    const run = rec.sport === 'run';
    w.rideMenu.close();
    recap.show({
      summary: run
        ? summarizeRun(rec, { thresholdPaceSPerKm: w.settings.runPace() })
        : summarize(rec, { ftpW, ...(done ? { workout: done.workout } : {}) }),
      eyebrow: done ? tr('Séance terminée') : run ? tr('Course terminée') : tr('Sortie terminée'),
      title: done?.workout.name ?? w.journey.name,
      place: w.journey.name,
      startMs: rec.startMs,
      defaultName: exporter.defaultName(),
      strava: exporter.strava(),
      platforms: LOG_PLATFORMS.filter((id) => exporter.platform(id) === 'ready'),
      rideRunning: run ? w.runActive() : w.rideSession.active,
      followUp: exporter.followUp(),
      afterGroup: !!done && groupRide,
    });
    // Les points de la sortie arrivent un instant après : le carnet doit d'abord l'avoir écrite.
    if (!run) w.progressRecap(rec.startMs, rec.endMs);
    w.log(`récapitulatif : ${Math.round(rec.timerS)} s, Strava ${exporter.strava()}, ${LOG_PLATFORMS.map((id) => `${id} ${exporter.platform(id)}`).join(', ')}`);
  }

  // Aperçu du récapitulatif sans rouler, en développement seulement (voir ui/recap/recap-demo.ts) : ?recap, ?recap=libre…
  if (import.meta.env.DEV && w.params.has('recap')) {
    const sample = SAMPLE_WORKOUTS.find((s) => s.id === 'sweet-spot')!;
    void import('../ui/recap/recap-demo').then((m) => {
      w.router.go('sortie');
      m.showRecapDemo($('recap').parentElement!, w.params.get('recap') ?? '', parseWorkout(sample.fileName, sample.text), w.readFtp(), w.journey.name);
    });
  }
}
