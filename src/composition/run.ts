import type { RunSession } from '../app/run-session';
import type { Figure } from '../render/ride-view';
import type { Wiring } from './wiring';

/**
 * La course à pied dans le monde virtuel : la session de course (chargée à part, avec les pilotes du tapis et du capteur
 * de foulée), le coureur dans la vue 3D, le bouton « Rouler » qui démarre une course quand le garage est en mode course.
 * Le HUD la lit par `w.runLive` (composition/hud.ts).
 */
export function composeRun(w: Wiring): void {
  let session: RunSession | undefined;
  let loading: Promise<RunSession> | undefined;

  /** La session et les capteurs de course ne se chargent qu'à la première course : le lancement du vélo ne les paie pas. */
  const load = () =>
    (loading ??= Promise.all([import('../app/run-session'), w.runSensors()]).then(([m, sensors]) => {
      const s = new m.RunSession({ course: w.journey, reading: () => sensors.reading() });
      wire(s);
      session = s;
      return s;
    }));

  w.runActive = () => !!session?.active;
  w.runLive = () => (session?.active && session.frame ? { frame: session.frame, climbM: session.climbM } : undefined);
  w.stopRun = () => session?.stop();
  w.startRun = async () => {
    const s = await load();
    if (s.active || w.rideSession.active) return;
    w.autoStart.disarm();
    s.start(w.home.selectedCourseId(), { massKg: w.riderInputs.rideMassKg, thresholdPaceSPerKm: w.settings.runPace() });
  };

  /** Qui avance dans la vue : le coureur dès que le garage est en course (même avant le départ), sauf pendant une sortie à vélo. */
  const figure = (): Figure => (w.devicesView.sport === 'run' && !w.rideSession.active ? 'run' : 'bike');
  w.applyFigure = () => w.rideViews.view?.setFigure(figure());
  w.rideViews.on('ready', (v) => v.setFigure(figure()));

  function wire(s: RunSession) {
    s.on('started', (runner) => {
      w.exporter.setSport('run'); // l'enregistrement de la course, pour son fichier et son récapitulatif
      w.syncViewWorld(); // un parcours d'un autre monde : la vue se refait pour lui
      w.rideViews.view?.setFigure('run');
      w.rideControls.showRideActive(true, 'run');
      w.riderInputs.lockMass(true);
      w.refreshRideBlock();
      w.log(`course virtuelle démarrée (${runner.massKg} kg)`);
    });
    s.on('tick', ({ snapshot: r, measuredPowerW, underway }) => {
      if (underway) w.exporter.onRun(r, w.journey.pointAt(r.distanceM), measuredPowerW); // l'enregistrement part au premier pas, pas à « Démarrer la course »
      w.workoutSession.onRunMeasurement(underway ? r.speedKmh : 0); // séance de course : départ à la première foulée, pause quand la bande s'arrête
      w.rideViews.view?.setState({ distanceM: r.distanceM, speedKmh: r.speedKmh, cadenceRpm: 0, powerW: 0, ftpW: 0, stepCadenceSpm: r.cadenceSpm, gait: r.gait });
      // La salle aussi, comme pour une sortie : la cadence est celle des pas. Elle limite elle-même les envois.
      // Une sortie à vélo lancée pendant la course (suivi, séance de groupe) parle seule : deux places feraient sauter le coureur.
      if (!w.rideSession.active) w.world.update({ pos: w.journey.locate(r.distanceM), speedMs: r.speedKmh / 3.6, powerW: r.powerW, cadenceRpm: r.cadenceSpm, riding: true });
    });
    s.on('stopped', (distanceM) => {
      if (w.workoutSession.running && w.workoutSession.isRun) w.workoutSession.stop('course arrêtée');
      // Le coureur reste debout à sa place.
      w.rideViews.view?.setState({ distanceM, speedKmh: 0, cadenceRpm: 0, powerW: 0, ftpW: 0, stepCadenceSpm: 0, gait: 'stand' });
      if (!w.rideSession.active) w.world.update({ pos: w.journey.locate(distanceM), speedMs: 0, powerW: 0, cadenceRpm: 0, riding: false }, true);
      w.rideControls.showRideActive(false, 'run');
      w.riderInputs.lockMass(false);
      w.refreshRideBlock();
      w.log('course virtuelle arrêtée');
    });
  }

  // Un tapis ou un capteur de foulée qui se connecte (ou se perd) débloque (ou bloque) « Rouler ».
  w.devices.on('changed', () => w.refreshRideBlock());
}
