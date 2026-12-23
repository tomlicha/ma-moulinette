import { CrowdView } from '../ui/ride/crowd-view';
import { RiderSettingsSync } from '../app/rider-settings-sync';
import { WebBluetoothTrainer } from '../infra/sensors/ble/web-bluetooth';
import { WorldClient } from '../infra/net/world-client';
import { blockSource, workoutSource } from '../infra/sync/sources';
import { createSyncClient } from '../infra/sync/client';
import { AccountSession } from '../app/account-session';
import { offersSimulator } from '../domain/devices/simulator-access';
import { synchronizeFinalSurge } from '../app/final-surge-sync';
import { purgeProviderWorkouts } from '../app/provider-purge';
import { synchronizeProvider } from '../app/provider-sync';
import { ProviderAutoSync } from '../app/provider-auto-sync';
import { importTrainingPeaksWorkouts as fetchTrainingPeaksWorkouts, trainingPeaksStatus } from '../infra/net/trainingpeaks';
import { finalSurgeStatus, importFinalSurgeWorkouts as fetchFinalSurgeWorkouts } from '../infra/net/final-surge';
import { intervalsStatus } from '../infra/net/intervals-status';
import { nolioStatus } from '../infra/net/nolio-status';

// Le reste du client intervals.icu n'est chargé qu'à la première synchronisation : il ne pèse pas sur le lancement.
const fetchIntervalsWorkouts = (startDate: string, endDate: string) => import('../infra/net/intervals').then((m) => m.importIntervalsWorkouts(startDate, endDate));
const fetchNolioWorkouts = (startDate: string, endDate: string) => import('../infra/net/nolio').then((m) => m.importNolioWorkouts(startDate, endDate));
// La mise en bibliothèque des séances reçues, chargée à leur arrivée (budget du lancement).
const mapAndSaveFinalSurgeWorkouts = (options: Parameters<typeof import('../app/final-surge-import').importFinalSurgeWorkouts>[0]) => import('../app/final-surge-import').then((x) => x.importFinalSurgeWorkouts(options));
const mapAndSaveTrainingPeaksWorkouts = (options: Parameters<typeof import('../app/trainingpeaks-import').importTrainingPeaksWorkouts>[0]) => import('../app/trainingpeaks-import').then((x) => x.importTrainingPeaksWorkouts(options));
const mapAndSaveIntervalsWorkouts = (options: Parameters<typeof import('../app/intervals-import').importIntervalsWorkouts>[0]) => import('../app/intervals-import').then((x) => x.importIntervalsWorkouts(options));
const mapAndSaveNolioWorkouts = (options: Parameters<typeof import('../app/nolio-import').importNolioWorkouts>[0]) => import('../app/nolio-import').then((x) => x.importNolioWorkouts(options));
import { devLogin, fetchAccount, logout, nativeStravaLogin, saveDisplayName } from '../infra/net/account';
import { Moulinette, isNativeShell } from '../infra/native/shell';
import { setupAccount } from '../ui/account/account-chip';
import type { Wiring } from './wiring';

const FINAL_SURGE_ERG_KEY = 'mamoulinette.final-surge-erg';
const finalSurgeErgMode = (w: Wiring) => w.prefs.getItem(FINAL_SURGE_ERG_KEY) !== 'false';
const TRAINING_PEAKS_ERG_KEY = 'mamoulinette.trainingpeaks-erg';
const trainingPeaksErgMode = (w: Wiring) => w.prefs.getItem(TRAINING_PEAKS_ERG_KEY) !== 'false';
const INTERVALS_ERG_KEY = 'mamoulinette.intervals-erg';
const intervalsErgMode = (w: Wiring) => w.prefs.getItem(INTERVALS_ERG_KEY) !== 'false';
const NOLIO_ERG_KEY = 'mamoulinette.nolio-erg';
const nolioErgMode = (w: Wiring) => w.prefs.getItem(NOLIO_ERG_KEY) !== 'false';

export function composeAccount(w: Wiring): void {
  // Données du coureur synchronisées avec son compte : FTP, masse, séances, « Mes blocs » (docs/design/compte.md).
  const riderSettingsSync = new RiderSettingsSync({
    settings: w.settings,
    journal: w.syncJournal,
    inputs: w.riderInputs,
    ftpChanged: w.ftpChanged,
    refreshProfile: () => w.riderProfile.refresh(),
  });

  /** Séances changées depuis un autre appareil : l'éditeur et la liste de la sortie suivent, la séance choisie aussi. */
  function workoutsChanged(ids: Set<string>) {
    w.editor.libraryChanged();
    const before = w.homeWorkouts.choice;
    w.refreshWorkoutChoices();
    const changed = w.homeWorkouts.choice !== before || (before.startsWith('lib:') && (ids.size === 0 || ids.has(before.slice(4))));
    if (changed && !w.workoutSession.running) w.chooseWorkout(w.homeWorkouts.choice);
  }

  // Le tableau reste ouvert : les modules suivants (nouveautés) y ajoutent leurs sources avant la première synchronisation,
  // qui attend la réponse du compte, donc commence après la composition.
  w.syncSources = [riderSettingsSync, workoutSource(w.library, workoutsChanged), blockSource(w.blockLibrary, () => w.editor.libraryChanged())];

  const sync = createSyncClient({
    journal: w.syncJournal,
    sources: w.syncSources,
    log: w.log,
  });

  let signedIn = false;
  let finalSurgeSyncInFlight: Promise<void> | undefined;
  const synchronizeConnectedFinalSurge = (): Promise<void> => {
    if (!signedIn) return Promise.resolve();
    if (finalSurgeSyncInFlight) return finalSurgeSyncInFlight;
    finalSurgeSyncInFlight = (async () => {
      const state = await finalSurgeStatus();
      if (!state.connected) return;
      const result = await synchronizeFinalSurge({
        fetchWorkouts: fetchFinalSurgeWorkouts,
        importWorkouts: (workouts) => mapAndSaveFinalSurgeWorkouts({ library: w.library, workouts, ftpW: w.readFtp(), ergMode: finalSurgeErgMode(w) }),
      });
      if (result.created || result.updated) w.refreshWorkoutChoices();
      const message = `Final Surge : ${result.created} créée(s), ${result.updated} mise(s) à jour, ${result.unchanged} inchangée(s), ${result.skipped} ignorée(s).`;
      w.log(message);
      for (const error of result.errors) w.log(`Final Surge : ${error}`);
    })().catch((error) => {
      w.log(`Synchronisation Final Surge impossible : ${error instanceof Error ? error.message : 'erreur inconnue'}`);
    }).finally(() => {
      finalSurgeSyncInFlight = undefined;
    });
    return finalSurgeSyncInFlight;
  };

  const syncTrainingPeaks = () => synchronizeProvider({
    fetchWorkouts: fetchTrainingPeaksWorkouts,
    importWorkouts: (workouts) => mapAndSaveTrainingPeaksWorkouts({ library: w.library, workouts, ftpW: w.readFtp(), ergMode: trainingPeaksErgMode(w) }),
  });
  const trainingPeaksAutoSync = new ProviderAutoSync({
    label: 'TrainingPeaks',
    isSignedIn: () => signedIn,
    isConnected: async () => (await trainingPeaksStatus()).connected,
    sync: syncTrainingPeaks,
    onChanged: w.refreshWorkoutChoices,
    log: w.log,
  });

  const syncIntervals = () => synchronizeProvider({
    fetchWorkouts: fetchIntervalsWorkouts,
    importWorkouts: (workouts) => mapAndSaveIntervalsWorkouts({ library: w.library, workouts, ftpW: w.readFtp(), ergMode: intervalsErgMode(w) }),
  });
  const intervalsAutoSync = new ProviderAutoSync({
    label: 'intervals.icu',
    isSignedIn: () => signedIn,
    isConnected: async () => (await intervalsStatus()).connected,
    sync: syncIntervals,
    onChanged: w.refreshWorkoutChoices,
    log: w.log,
  });

  const syncNolio = () => synchronizeProvider({
    fetchWorkouts: fetchNolioWorkouts,
    importWorkouts: (workouts) => mapAndSaveNolioWorkouts({ library: w.library, workouts, ftpW: w.readFtp(), ergMode: nolioErgMode(w) }),
  });
  /** Accès retiré : les séances venues de Nolio doivent disparaître (conditions de leur API). */
  const forgetNolioWorkouts = () => {
    const removed = purgeProviderWorkouts(w.library, 'nolio');
    if (removed) {
      w.refreshWorkoutChoices();
      w.log(`Nolio : ${removed} séance(s) importée(s) retirée(s)`);
    }
    return removed;
  };
  const nolioAutoSync = new ProviderAutoSync({
    label: 'Nolio',
    isSignedIn: () => signedIn,
    isConnected: async () => {
      const state = await nolioStatus();
      // Accès retiré chez Nolio, ou déconnexion faite sur un autre appareil : on ne garde pas leurs séances.
      if (state.configured && !state.connected) forgetNolioWorkouts();
      return state.connected;
    },
    sync: syncNolio,
    onChanged: w.refreshWorkoutChoices,
    log: w.log,
  });

  // À chaque retour au premier plan, les données du compte et les séances Final Surge peuvent avoir changé.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void synchronizeConnectedFinalSurge();
      void trainingPeaksAutoSync.run();
      void intervalsAutoSync.run();
      void nolioAutoSync.run();
    }
    void sync.now();
    const dev = w.trainerCtl.device;
    if (document.visibilityState === 'visible' && dev instanceof WebBluetoothTrainer) dev.retryNow();
  });

  addEventListener('online', () => {
    void sync.now();
    void synchronizeConnectedFinalSurge();
    void trainingPeaksAutoSync.run();
    void intervalsAutoSync.run();
    void nolioAutoSync.run();
  });

  setInterval(() => {
    if (document.visibilityState === 'visible') void sync.now();
  }, 120_000);

  // Compte (connexion Strava, facultative) et salle temps réel : sans compte, on roule seul et l'export FIT reste là.
  const world = new WorldClient(w.journey.network);
  w.world = world;

  /** Le compte : qui est connecté et les gestes qui changent cela (app/account-session.ts). */
  const session = new AccountSession({
    api: {
      fetchAccount: () => fetchAccount(undefined, w.syncJournal.device),
      saveDisplayName: (name) => saveDisplayName(name),
      logout: () => logout(),
      devLogin: (name) => devLogin(name),
      nativeStravaLogin: () => nativeStravaLogin((x) => Moulinette.authenticate(x)),
    },
    store: w.prefs,
    env: () => {
      const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
      return { userAgent: navigator.userAgent, platform: nav.userAgentData?.platform };
    },
    native: isNativeShell(),
    log: w.log,
  });
  // Sur l'accueil, le compte vit dans l'ordinateur du garage (docs/design/accueil-garage.md) ; ailleurs, dans l'en-tête.
  const hosts = [...document.querySelectorAll<HTMLElement>('.home-top')].map((h) => (h.closest('[data-view="accueil"]') ? document.getElementById('garage-computer-account')! : h));
  const account = setupAccount({
    hosts,
    session,
    fill: (menus, menu, userId) => import('../ui/account/connection-rows').then((m) => m.fillConnections(w.prefs, menus, menu, userId)),
  });
  // La fenêtre « Strava connecté » n'est chargée qu'à sa première ouverture, comme les autres (budget du lancement).
  let stravaDialog: Promise<void> | undefined;
  window.addEventListener('mm:strava-open', () => {
    if (stravaDialog) return;
    stravaDialog = import('../ui/account/strava-dialog').then(({ setupStravaDialog }) => {
      setupStravaDialog({ session });
      window.dispatchEvent(new Event('mm:strava-open'));
    }).catch((error) => {
      stravaDialog = undefined;
      w.log(`Strava : fenêtre indisponible (${error instanceof Error ? error.message : 'erreur inconnue'})`);
    });
  });
  const syncFinalSurge = () => synchronizeFinalSurge({
    fetchWorkouts: fetchFinalSurgeWorkouts,
    importWorkouts: (workouts) => mapAndSaveFinalSurgeWorkouts({ library: w.library, workouts, ftpW: w.readFtp(), ergMode: finalSurgeErgMode(w) }),
  });
  // Comme celui de TrainingPeaks, le dialogue Final Surge n'est chargé qu'à sa première ouverture depuis le menu.
  let finalSurgeDialog: Promise<void> | undefined;
  window.addEventListener('mm:final-surge-open', () => {
    if (finalSurgeDialog) return;
    finalSurgeDialog = import('../ui/account/final-surge-dialog').then(({ setupFinalSurgeDialog }) => {
      setupFinalSurgeDialog({
        syncWorkouts: syncFinalSurge,
        onImported: w.refreshWorkoutChoices,
        log: w.log,
        ergMode: () => finalSurgeErgMode(w),
        setErgMode: (enabled) => w.prefs.setItem(FINAL_SURGE_ERG_KEY, String(enabled)),
      });
      window.dispatchEvent(new Event('mm:final-surge-open'));
    }).catch((error) => {
      finalSurgeDialog = undefined;
      w.log(`Final Surge : fenêtre indisponible (${error instanceof Error ? error.message : 'erreur inconnue'})`);
    });
  });
  // « Mes données » (pages légales, suppression du compte) : chargée à la première ouverture depuis le menu.
  let dataDialog: Promise<void> | undefined;
  window.addEventListener('mm:data-open', () => {
    if (dataDialog) return;
    dataDialog = import('./account-data').then(({ composeAccountData }) => {
      composeAccountData(w, session);
      window.dispatchEvent(new Event('mm:data-open'));
    }).catch((error) => {
      dataDialog = undefined;
      w.log(`Mes données : fenêtre indisponible (${error instanceof Error ? error.message : 'erreur inconnue'})`);
    });
  });
  // Fenêtre Garmin Connect : même chargement à la demande que les deux précédentes.
  let garminDialog: Promise<void> | undefined;
  window.addEventListener('mm:garmin-open', () => {
    if (garminDialog) return;
    garminDialog = import('../ui/account/garmin-dialog').then(({ setupGarminDialog }) => {
      setupGarminDialog({ log: w.log });
      window.dispatchEvent(new Event('mm:garmin-open'));
    }).catch((error) => {
      garminDialog = undefined;
      w.log(`Garmin : fenêtre indisponible (${error instanceof Error ? error.message : 'erreur inconnue'})`);
    });
  });
  // Fenêtre intervals.icu : même chargement à la demande.
  let intervalsDialog: Promise<void> | undefined;
  window.addEventListener('mm:intervals-open', () => {
    if (intervalsDialog) return;
    intervalsDialog = import('../ui/account/intervals-dialog').then(({ setupIntervalsDialog }) => {
      setupIntervalsDialog({
        syncWorkouts: syncIntervals,
        onImported: w.refreshWorkoutChoices,
        log: w.log,
        ergMode: () => intervalsErgMode(w),
        setErgMode: (enabled) => w.prefs.setItem(INTERVALS_ERG_KEY, String(enabled)),
      });
      window.dispatchEvent(new Event('mm:intervals-open'));
    }).catch((error) => {
      intervalsDialog = undefined;
      w.log(`intervals.icu : fenêtre indisponible (${error instanceof Error ? error.message : 'erreur inconnue'})`);
    });
  });
  // Fenêtre Nolio : même chargement à la demande.
  let nolioDialog: Promise<void> | undefined;
  window.addEventListener('mm:nolio-open', () => {
    if (nolioDialog) return;
    nolioDialog = import('../ui/account/nolio-dialog').then(({ setupNolioDialog }) => {
      setupNolioDialog({
        syncWorkouts: syncNolio,
        onImported: w.refreshWorkoutChoices,
        log: w.log,
        ergMode: () => nolioErgMode(w),
        setErgMode: (enabled) => w.prefs.setItem(NOLIO_ERG_KEY, String(enabled)),
        forgetWorkouts: forgetNolioWorkouts,
      });
      window.dispatchEvent(new Event('mm:nolio-open'));
    }).catch((error) => {
      nolioDialog = undefined;
      w.log(`Nolio : fenêtre indisponible (${error instanceof Error ? error.message : 'erreur inconnue'})`);
    });
  });
  // Le dialogue TrainingPeaks n'est chargé qu'à la première ouverture depuis le menu : il ne pèse pas sur le lancement
  // (budget : tools/ci/bundle-budget.mjs). Une fois monté, il écoute lui-même l'événement ; on le lui rejoue une fois.
  let trainingPeaksDialog: Promise<void> | undefined;
  window.addEventListener('mm:trainingpeaks-open', () => {
    if (trainingPeaksDialog) return;
    trainingPeaksDialog = import('../ui/account/trainingpeaks-dialog').then(({ setupTrainingPeaksDialog }) => {
      setupTrainingPeaksDialog({
        syncWorkouts: syncTrainingPeaks,
        onImported: w.refreshWorkoutChoices,
        log: w.log,
        ergMode: () => trainingPeaksErgMode(w),
        setErgMode: (enabled) => w.prefs.setItem(TRAINING_PEAKS_ERG_KEY, String(enabled)),
      });
      window.dispatchEvent(new Event('mm:trainingpeaks-open'));
    }).catch((error) => {
      trainingPeaksDialog = undefined;
      w.log(`TrainingPeaks : fenêtre indisponible (${error instanceof Error ? error.message : 'erreur inconnue'})`);
    });
  });

  // La première synchronisation du compte précède l'import Final Surge, afin que les séances déjà synchronisées
  // depuis un autre appareil soient présentes avant la déduplication.
  let firstSync: Promise<void> = Promise.resolve();
  /** Le personnage proposé d'après Strava, une fois par compte et par ouverture (chargé à part). */
  let offered: string | undefined;
  session.on('changed', (s) => {
    // Le nom du compte s'imprime dans le dos de la combinaison de triathlon (chargé à la demande : le lancement reste léger).
    w.accountUserId = s.kind === 'signed-in' ? s.user.id : undefined;
    w.accountPieces = s.kind === 'signed-in' ? s.user.pieces : undefined;
    w.accountMeetGifts = s.kind === 'signed-in' ? s.user.meetGifts : undefined;
    const name = s.kind === 'signed-in' ? s.user.displayName : '';
    void import('../render/riders/wearer-name').then((m) => m.wearerName.set(name));
    if (s.kind === 'signed-in' && offered !== s.user.id) {
      offered = s.user.id;
      void import('./figure-offer-kit').then((m) => m.offerFigure(w, s.user)).catch((e: unknown) => w.log(`personnage : proposition impossible (${e instanceof Error ? e.message : e})`));
    }
    signedIn = s.kind === 'signed-in';
    w.devicesView.simulator = offersSimulator(import.meta.env.DEV, location.hostname, s.kind === 'signed-in' ? s.user : undefined);
    if (w.devicesView.simulator) void import('./virtual-riders').then((m) => m.setupVirtualRiders());
    w.renderDevices();
    if (s.kind === 'signed-in' && s.user.nameConfirmed) world.connect();
    else world.disconnect();
    firstSync = sync.setUser(s.kind === 'signed-in' ? s.user : undefined, { adoptDevice: s.kind === 'signed-in' && s.adoptDevice === true });
    w.rideLogAccount(s.kind === 'signed-in' ? s.user : undefined, s.kind === 'signed-in' && s.adoptDevice === true);
    w.lastRideAccount(s.kind === 'signed-in' ? { kind: 'signed-in', id: s.user.id } : { kind: s.kind === 'signed-out' ? 'signed-out' : 'unknown' });
    if (signedIn) void firstSync.then(synchronizeConnectedFinalSurge).then(() => trainingPeaksAutoSync.run()).then(() => intervalsAutoSync.run()).then(() => nolioAutoSync.run());
  });
  // Qui est connecté, puis la première synchronisation : ce qui dépend du compte attend cela.
  w.accountSettled = session
    .refresh()
    .catch(() => undefined)
    .then(() => firstSync)
    .catch(() => undefined);

  const crowdView = new CrowdView(w.riderTags, w.ridePanel);
  w.crowd = crowdView;
  const showCrowd = () => crowdView.render(world.status, world.population);
  world.onStatus = (s) => {
    account.setWorld(s, world.population);
    showCrowd();
    w.log(`multijoueur : ${s}`);
  };
  world.onRoster = (event, name) => w.log(`multijoueur : ${name} ${event === 'join' ? 'arrive' : 'part'}`);
  // Qui a coupé : 1006 sans raison = réseau ou plateforme ; 4xxx = la salle elle-même. Le mot « perdue » fait partir le rapport vers D1,
  // avec les lignes qui précèdent ; une fermeture voulue par la salle (autre onglet, version périmée) reste dans le journal seul.
  world.onClosed = (i) =>
    w.log(`multijoueur : ${i.retryInS === undefined ? 'fermée par la salle' : 'connexion perdue'} (code ${i.code} ${i.reason || '-'}, en ligne ${i.onlineS ?? '-'} s, muette ${i.silentS ?? '-'} s, page ${document.visibilityState})`);
  // Un iPhone qui passe la page en arrière-plan suspend ses connexions : on veut voir l'heure à laquelle cela arrive.
  document.addEventListener('visibilitychange', () => w.log(`page ${document.visibilityState}`));
  setInterval(() => {
    account.setWorld(world.status, world.population);
    showCrowd();
  }, 1000);
}
