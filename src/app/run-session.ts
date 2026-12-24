import type { Course } from '../domain/course/course';
import { ClimbCounter } from '../domain/sim/climb-counter';
import { paceZoneOf, PACE_ZONES, type PaceZoneInfo } from '../domain/run/pace-zones';
import { Run, type RunInput, type RunSnapshot } from '../domain/run/run';
import { DEFAULT_RUNNER, thresholdSpeed, type RunnerParams } from '../domain/run/runner-params';
import { RunStartDetector } from '../domain/run/start-detector';
import { TypedEmitter } from '../shared/util/typed-emitter';

/** Le parcours tel que la course le lit : celui de la sortie (`Journey`), qu'on remet au départ choisi. */
export interface RunCourse extends Course {
  setCourse(courseId: string): void;
}

/** Ce que la course publie à chaque pas : où en est le coureur, et où en est son effort. */
export interface RunFrame {
  snapshot: RunSnapshot;
  /** La course est partie (`RunStartDetector`) : d'ici là, ni l'enregistrement ni la séance ne partent. Reste vrai jusqu'à l'arrêt. */
  underway: boolean;
  /** Zone d'allure de la vitesse du moment ; absente à l'arrêt. */
  zone?: PaceZoneInfo;
  /** Vitesse rapportée à la vitesse au seuil (1 : au seuil). */
  thresholdRatio: number;
  /** Puissance mesurée par le capteur de foulée (Stryd), sinon celle estimée par le modèle, en W. */
  powerW: number;
  /** La puissance mesurée seule (Stryd) : l'enregistrement ne garde qu'elle. */
  measuredPowerW?: number;
}

export interface RunSessionDeps {
  course: RunCourse;
  /** Les capteurs de course, lus à chaque pas (`RunSensors.reading`) ; `atMs` : l'heure à laquelle leur fraîcheur se juge. */
  reading: (atMs: number) => RunInput & { powerW?: number; steps?: boolean };
  clock?: () => number;
}

/** Le pas de la course : toutes les 100 ms, comme la sortie à vélo. */
const TICK_MS = 100;

/**
 * Une course virtuelle : son départ, son pas régulier, son arrêt.
 *
 * Une seule responsabilité : faire avancer le coureur sur le parcours à partir de ce que disent le tapis et le capteur
 * de foulée (`Run`), et le dire (`tick`). Elle ne touche ni à l'écran ni à la vue 3D. Pas de pause : sans mesure, la
 * vitesse retombe à 0 et le coureur s'arrête sur place ; il repart dès que la bande tourne.
 */
export class RunSession extends TypedEmitter<{
  started: [runner: RunnerParams];
  tick: [frame: RunFrame];
  stopped: [distanceM: number];
}> {
  private run?: Run;
  private timer?: ReturnType<typeof setInterval>;
  private lastTickMs = 0;
  private last?: RunFrame;
  private underway = false;
  private departure = new RunStartDetector();
  private readonly climb = new ClimbCounter();
  private readonly clock: () => number;

  constructor(private readonly deps: RunSessionDeps) {
    super();
    this.clock = deps.clock ?? (() => performance.now());
  }

  get active(): boolean {
    return this.run !== undefined;
  }

  /** Dernier pas de la course en cours ; `undefined` hors course. */
  get frame(): RunFrame | undefined {
    return this.run ? this.last : undefined;
  }

  /** Dénivelé positif de la course, en m. */
  get climbM(): number {
    return this.climb.total;
  }

  /** Démarre une course au départ du parcours `courseId`. Sans effet si une course est déjà en cours. */
  start(courseId: string, runner: Partial<RunnerParams> = {}): void {
    if (this.run) return;
    const params = { ...DEFAULT_RUNNER, ...runner };
    this.deps.course.setCourse(courseId);
    this.run = new Run(this.deps.course, params);
    this.underway = false;
    this.departure = new RunStartDetector();
    this.last = this.frameOf(this.run.snapshot(), undefined);
    this.climb.reset();
    this.lastTickMs = this.clock();
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.emit('started', params);
  }

  stop(): void {
    const run = this.run;
    if (!run) return;
    clearInterval(this.timer);
    this.run = undefined;
    this.emit('stopped', run.snapshot().distanceM);
  }

  /** Un pas : mesures → modèle du coureur → ce que chacun en fait (`tick`). Public pour les tests. */
  tick(): void {
    const run = this.run;
    if (!run) return;
    const now = this.clock();
    // La fraîcheur des mesures se juge à l'heure où ce pas était dû. Après une page figée (vue 3D lourde, onglet
    // suspendu), le pas est servi avant les mesures en attente : jugé à l'heure qu'il est, le capteur passait pour muet et
    // le coureur freinait d'un coup. Un capteur qui se tait vraiment est vu au pas suivant.
    const reading = this.deps.reading(Math.min(now, this.lastTickMs + TICK_MS));
    const dtS = (now - this.lastTickMs) / 1000;
    const snapshot = run.advance(dtS, reading);
    this.lastTickMs = now;
    this.climb.add(snapshot.altitudeM);
    // Ni la marche jusqu'au tapis ni la bande qui tourne sous un coureur sur les repose-pieds ne sont un départ.
    this.underway = this.departure.update(dtS, reading);
    this.last = this.frameOf(snapshot, reading.powerW);
    this.emit('tick', this.last);
  }

  private frameOf(snapshot: RunSnapshot, measuredPowerW: number | undefined): RunFrame {
    const speedMs = snapshot.speedKmh / 3.6;
    const runner = this.run!.runner;
    const moving = snapshot.paceSPerKm !== undefined;
    const zoneId = moving ? paceZoneOf(speedMs, runner.thresholdPaceSPerKm) : undefined;
    return {
      snapshot,
      underway: this.underway,
      ...(zoneId ? { zone: PACE_ZONES.find((z) => z.id === zoneId)! } : {}),
      thresholdRatio: speedMs / thresholdSpeed(runner),
      powerW: Math.round(measuredPowerW ?? snapshot.powerW),
      ...(measuredPowerW !== undefined ? { measuredPowerW: Math.round(measuredPowerW) } : {}),
    };
  }
}
