import type { DeviceManager } from '../../app/device-manager';
import type { RideSession } from '../../app/ride-session';
import type { RunFrame } from '../../app/run-session';
import type { Sport } from '../../app/settings-store';
import type { SensorReadings } from '../../app/sensor-readings';
import type { WorkoutAveragePower } from '../../app/workout-average-power';
import type { TrainerController } from '../../app/trainer-controller';
import type { WorkoutSession } from '../../app/workout-session';
import { RUN_REF } from '../../domain/workout/scale';
import { runCue } from './hud-model';
import type { Journey } from '../../domain/sim/journey';
import type { RideHud } from './hud';
import type { RidePanel } from './ride-panel';

/** Un palier de séance d'au plus cette durée, en s, est « court ». */
const SHORT_STEP_S = 90;
/** Fenêtre de la puissance affichée sur un palier court, en ms. */
const SHORT_WINDOW_MS = 1000;

export interface HudPresenterContext {
  hud: RideHud;
  ridePanel: RidePanel;
  journey: Journey;
  readings: SensorReadings;
  trainer: TrainerController;
  devices: DeviceManager;
  rideSession: RideSession;
  workoutSession: WorkoutSession;
  workoutAverage: WorkoutAveragePower;
  readFtp: () => number;
  /** L'écran Sortie est ouvert : le HUD ne se met à jour (et les flèches ne servent) que là. */
  rideScreenOpen: () => boolean;
  /** Le sport choisi (garage) : en course à pied, le HUD montre l'allure, même avant le départ. */
  sport?: () => Sport;
  /** La course en cours, s'il y en a une, et son dénivelé. */
  run?: () => { frame: RunFrame; climbM: number } | undefined;
  /** Un tapis ou un capteur de foulée répond. */
  runDeviceConnected?: () => boolean;
  /** L'équilibre des jambes, si un capteur de puissance est connecté (composition/power-meter.ts). */
  balance?: () => { leftPct?: number } | undefined;
  /** La zone cardiaque d'un battement, si le coureur a importé les siennes. */
  hrZone?: (bpm: number, sport: Sport) => string | undefined;
  /** La séance qui attend le premier coup de pédale. */
  pendingWorkout?: () => string | undefined;
}

/**
 * Ce que le HUD et l'encart de la sortie affichent à chaque instant : il lit les mesures, la sortie, la séance et le
 * trainer, et les donne à l'affichage. Il porte aussi les choix du coureur sur la route (touche du HUD, flèches du
 * clavier, sortie de la piste d'un vélodrome), qui passent par le trajet.
 */
export class HudPresenter {
  /** Palier de séance affiché au dernier rendu, pour repartir d'une moyenne neuve à chaque changement. */
  private lastStep?: object;

  constructor(private readonly c: HudPresenterContext) {
    setInterval(() => this.render(), 125);
    // Choix au carrefour : touche du HUD, ou flèches gauche et droite pour glisser la sélection d'une route à l'autre.
    c.hud.onChoose = (i) => {
      if (c.journey.choose(i)) this.render();
    };
    c.ridePanel.onTrackExit = () => {
      c.journey.setTrackExit(!c.journey.trackExitArmed);
      this.render();
    };
    document.addEventListener('keydown', (e) => this.onKey(e));
  }

  render(): void {
    const { hud, ridePanel, journey, readings, trainer, devices, rideSession, workoutSession } = this.c;
    if (!this.c.rideScreenOpen()) return;
    if (!rideSession.active && this.c.sport?.() === 'run') return this.renderRun();
    const live = rideSession.snapshot; // la sortie en cours ; `undefined` hors sortie
    const runner = workoutSession.runner;
    const woState = workoutSession.state;
    const step = woState && !woState.done ? woState.step : undefined;
    if (step !== this.lastStep) readings.startNewStep();
    this.lastStep = step;
    // Palier court (30/30…) : la moyenne se resserre à 1 s pour que la montée de la puissance se voie tout de suite.
    const short = !!step && step.durationS <= SHORT_STEP_S;
    hud.update({
      pending: this.c.pendingWorkout?.(),
      powerW: readings.averagePowerW(short ? SHORT_WINDOW_MS : undefined),
      powerWindowS: short ? SHORT_WINDOW_MS / 1000 : 3,
      ...this.heart('bike'),
      cadenceRpm: readings.liveCadenceRpm(),
      balance: this.c.balance?.(),
      // Pendant la sortie, la vitesse virtuelle (celle qui fait avancer la vue) ; sinon celle mesurée par le trainer.
      speedKmh: live ? live.speedKmh : readings.speedKmh(),
      averagePowerW: this.c.workoutAverage.averageW,
      ftpW: runner?.ftpW ?? this.c.readFtp(),
      ride: live ? { snapshot: live, climbM: rideSession.climbM } : undefined,
      workout: runner && woState ? { workout: runner.workout, state: woState, ftpW: runner.ftpW, intensity: runner.intensity } : undefined,
      message: runner ? woState?.message : undefined,
      control: trainer.ergActive ? 'erg' : live && trainer.capabilities?.simulation ? 'sim' : undefined,
      trainerConnected: devices.states.trainer === 'connected',
      heartRateConnected: devices.states.hr === 'connected',
      ...(live ? { junction: journey.pendingJunction(live.distanceM) } : {}),
    });
    // Encart : la carte suit le coureur ; elle passe seule au premier plan 250 m avant un carrefour (docs/design/sortie.md).
    const at = live ? live.distanceM : 0;
    ridePanel.update({
      distanceM: at,
      pending: live ? journey.pendingJunction(at) : undefined,
      // Sur la piste d'un vélodrome : la touche de sortie remplace le panneau « Carrefour » de chaque tour.
      trackExit: live && journey.onTrack(at) ? { armed: journey.trackExitArmed, inM: journey.trackExitInM(at) } : undefined,
    });
  }

  private heart(sport: Sport) {
    const bpm = this.c.readings.heartRateBpm();
    return { heartRateBpm: bpm, heartRateZone: bpm === undefined ? undefined : this.c.hrZone?.(bpm, sport) };
  }

  /** Course à pied : l'allure, les pas par minute et la zone d'allure ; le parcours et les carrefours comme à vélo. */
  private renderRun(): void {
    const { hud, ridePanel, journey, devices } = this.c;
    const live = this.c.run?.();
    const s = live?.frame.snapshot;
    // Séance de course : les consignes en allure, et l'annonce du palier suivant (le coureur règle lui-même sa bande).
    const runner = this.c.workoutSession.runner;
    const woState = this.c.workoutSession.state;
    const workout = runner && woState && runner.workout.sport === 'run'
      ? { workout: runner.workout, state: woState, ftpW: RUN_REF, intensity: runner.intensity, thresholdPaceSPerKm: runner.thresholdPaceSPerKm }
      : undefined;
    hud.update({
      pending: this.c.pendingWorkout?.(),
      ...(workout ? { workout, message: woState!.message ?? runCue(woState!) } : {}),
      ...this.heart('run'),
      ftpW: this.c.readFtp(),
      trainerConnected: this.c.runDeviceConnected?.() ?? false,
      heartRateConnected: devices.states.hr === 'connected',
      run: live && s ? { paceSPerKm: s.paceSPerKm, zone: live.frame.zone, thresholdRatio: live.frame.thresholdRatio } : {},
      ...(live && s
        ? { cadenceRpm: s.cadenceSpm, speedKmh: s.speedKmh, ride: { snapshot: s, climbM: live.climbM }, junction: journey.pendingJunction(s.distanceM) }
        : {}),
    });
    const at = s?.distanceM ?? 0;
    ridePanel.update({
      distanceM: at,
      pending: s ? journey.pendingJunction(at) : undefined,
      trackExit: s && journey.onTrack(at) ? { armed: journey.trackExitArmed, inM: journey.trackExitInM(at) } : undefined,
    });
  }

  /** Où est le coureur sur le trajet, à vélo ou à pied ; `undefined` hors sortie. */
  private liveDistance(): number | undefined {
    return this.c.rideSession.snapshot?.distanceM ?? this.c.run?.()?.frame.snapshot.distanceM;
  }

  private onKey(e: KeyboardEvent): void {
    const { journey } = this.c;
    if (e.ctrlKey || e.metaKey || e.altKey || !this.c.rideScreenOpen() || document.querySelector('dialog[open]')) return;
    const t = e.target;
    if (t instanceof HTMLElement && t.closest('input, select, textarea, [contenteditable]')) return;
    const by = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    // Sur la piste : flèche droite, sortir à la prochaine porte ; flèche gauche, rester sur la piste.
    const at = this.liveDistance();
    if (by && at !== undefined && journey.onTrack(at)) {
      e.preventDefault();
      journey.setTrackExit(by > 0);
      this.render();
      return;
    }
    const p = by && at !== undefined ? journey.pendingJunction(at) : undefined;
    if (!by || !p) return;
    e.preventDefault();
    if (journey.choose(Math.min(p.options.length - 1, Math.max(0, p.selected + by)))) this.render();
  }
}
