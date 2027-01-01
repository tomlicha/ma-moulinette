import { tr } from '../shared/i18n/tr';
import { WorkoutAveragePower } from '../app/workout-average-power';
import { HudPresenter } from '../ui/ride/hud-presenter';
import type { LeaderChevron } from '../ui/ride/leader-chevron';
import { RideHud } from '../ui/ride/hud';
import { RideLoadingView } from '../ui/ride/ride-loading-view';
import { RidePanel } from '../ui/ride/ride-panel';
import { RiderTags } from '../ui/ride/rider-tags';
import { byId as $ } from '../ui/shared/dom';
import type { Wiring } from './wiring';

/** Un garage qui n'arrive pas ne retient pas la sortie plus longtemps. */
const GARAGE_WAIT_MAX_MS = 15_000;

export function composeHud(w: Wiring): void {
  const hud = new RideHud($('hud'), w.journey, { flat: w.quality === 'low' });
  w.hud = hud;
  w.workoutControls.dock(hud.controlsSlot); // les commandes de la séance, dans l'encart de séance

  const riderTags = new RiderTags($('rider-tags'));
  w.riderTags = riderTags;
  // Le chevron et l'habillage du meneur : chargés au premier meneur à montrer, seules les séances de groupe en ont besoin
  // (budget du JS et du CSS au lancement).
  let chevron: LeaderChevron | undefined;
  let chevronLoading: Promise<unknown> | undefined;
  const loadChevron = () =>
    (chevronLoading ??= import('../ui/ride/leader-chevron').then((m) => (chevron = new m.LeaderChevron($('view').parentElement!))));

  const ridePanel = new RidePanel($('near'), { journey: w.journey, prefs: w.prefs });
  w.ridePanel = ridePanel;

  // Ce que le HUD et l'encart affichent à chaque instant, et les choix du coureur sur la route (hud-presenter.ts).
  const presenter = new HudPresenter({
    hud,
    ridePanel,
    journey: w.journey,
    readings: w.readings,
    trainer: w.trainerCtl,
    devices: w.devices,
    rideSession: w.rideSession,
    workoutSession: w.workoutSession,
    workoutAverage: new WorkoutAveragePower(w.workoutSession, () => w.readings.powerW()),
    readFtp: w.readFtp,
    rideScreenOpen: () => w.router.current() === 'sortie',
    sport: () => w.devicesView.sport,
    run: () => w.runLive(),
    runDeviceConnected: () => w.runDeviceConnected(),
    hrZone: (bpm, sport) => w.hrZone?.(bpm, sport),
    pendingWorkout: () => {
      const name = w.autoStart.pending(w.departure.phase === 'road' && !w.departure.friendRide)?.name;
      w.rideControls.showPending(!!name);
      return name;
    },
    balance: () => w.balance?.(),
  });

  w.renderHud = () => presenter.render();

  /** Écran de chargement de la sortie (index.html, sortie.css) : visible tant que la vue 3D n'a pas dessiné sa première image. */
  const rideLoading = new RideLoadingView();

  w.rideViews.on('progress', (done, step) => rideLoading.progress(done, step));

  w.rideViews.on('ready', (v) => {
    performance.mark('view-ready'); // relevé par tools/audit/startup.cjs
    void v.firstFrame.then(() => rideLoading.hide());
    v.setActive(w.router.current() === 'sortie');
    v.setOthers(() => w.ridersHere());
    v.setLeader(() => w.leaderSlot());
    v.setPack(() => w.packInfo());
    v.onTags = (tags) => {
      riderTags.set(tags);
      if (tags[0]?.leader) void loadChevron(); // le nom du meneur, toujours en tête, attend son habillage
    };
    v.onLeader = (beacon) => {
      if (chevron) chevron.set(beacon);
      else if (beacon) void loadChevron();
    };
    v.onNearby = (n) => ridePanel.setNearby(n, w.rideSession.active ? w.rideSession.draft : 0);
    v.onStats = (s) => {
      w.telemetry.perf(s);
      rideLoading.showStats(s);
    };
    v.onResolution = (r) => w.log(`rendu 3D : résolution ${r} (selon le temps des images ; ?resolution=fixed pour la figer)`);
    v.onHalved = () => w.log('cadence 3D : 30 images par seconde');
    v.onShadowsOff = () => w.log('ombres : retirées, appareil à la peine');
    v.onShadowsReduced = () => w.log('ombres : allégées, appareil à la peine');
    if (v.shadowsOff) v.onShadowsOff();
    w.log(`rendu 3D : ${v.backend === 'webgpu' ? 'WebGPU' : 'WebGL2'} · qualité ${w.quality}${v.gpu ? ` · GPU ${v.gpu}` : ''}${w.rideViews.losses ? ` · reprise n° ${w.rideViews.losses}` : ''}`);
  });

  w.rideViews.on('lost', (loss, attempt, max) => w.log(`rendu 3D : GPU perdu (${loss.api} : ${loss.message}), reprise ${attempt}/${max}`));

  w.rideViews.on('retrying', () => rideLoading.retry());

  w.rideViews.on('rebuilding', () => rideLoading.retry(tr('Changement de monde')));

  w.rideViews.on('unavailable', (e) => {
    rideLoading.unavailable();
    w.log(`rendu 3D indisponible : ${e instanceof Error ? e.message : e}`);
  });

  // three.js (~1 Mio) n'est demandé qu'après le premier affichage, pendant un temps mort : l'accueil répond tout de suite.
  const startViewBuild = () => w.rideViews.start();
  const whenIdle = () => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(startViewBuild, { timeout: 2000 });
    else setTimeout(startViewBuild, 300);
  };
  // Le garage d'abord : le monde se construit une fois l'accueil à l'écran (ouvrir la sortie n'attend pas : `hurry`).
  const garageFirst = Promise.race([w.garageGate.opened, new Promise<void>((ok) => setTimeout(ok, GARAGE_WAIT_MAX_MS))]);
  void garageFirst.then(whenIdle);
}
