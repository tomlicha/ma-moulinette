import type { AutoStart } from '../app/auto-start';
import type { DoorOnline } from '../app/garage-door';
import type { DepartureStage } from '../app/garage-departure';
import type { Departure } from './departure';
import type { ChaseStart } from '../render/core/ride-feel';
import type { GarageFrame } from '../domain/garage/director';
import type { CameraFrame } from '../render/garage/garage-camera';
import type { PortalState } from '../render/garage/garage-view';

/** La porte du garage ouverte sur la route (docs/superpowers/specs/2026-12-08-porte-sur-le-monde-design.md), côté scène. */
export interface GaragePortalScene {
  setPortal(s: PortalState): void;
  setRiderHidden(on: boolean): void;
  /** L'image du metteur en scène et le cadrage de la dernière image dessinée. */
  last(): { frame: GarageFrame; camera: CameraFrame } | undefined;
  /** Appelé après chaque image du garage ; rend le désabonnement. */
  onFrame(cb: () => void): () => void;
  /**
   * La porte ancrée à la place de l'avatar de la route ; fabriquée côté garage, pour que le départ (chargé à part)
   * n'importe pas la géométrie du garage : un module partagé ajouterait un préchargement au lancement (budget).
   */
  portalTo(world: import('../domain/garage/portal').WorldAnchor): import('../domain/garage/door-portal').DoorPortal;
}
import type { CogDiagnostics } from '../app/cog-diagnostics';
import type { LogFn } from '../shared/util/log';
import type { BlockLibrary } from '../domain/workout/block-library';
import type { BlockReason } from '../ui/shared/blocked';
import type { ConnectionState } from '../infra/sensors/types';
import type { DeviceManager } from '../app/device-manager';
import type { CrowdView } from '../ui/ride/crowd-view';
import type { GroupSession } from '../app/group-session';
import type { DevicesView } from '../ui/devices/devices-view';
import type { FollowSession } from '../app/follow-session';
import type { NetPosition } from '../domain/course/track';
import type { GradeController } from '../app/grade-controller';
import type { HomeView } from '../ui/home/home-view';
import type { Journey } from '../domain/sim/journey';
import type { ManualControl } from '../app/manual-control';
import type { RideControlsView } from '../ui/ride/ride-controls-view';
import type { RideExport } from '../app/ride-export';
import type { RideHud } from '../ui/ride/hud';
import type { RidePanel } from '../ui/ride/ride-panel';
import type { RideSession } from '../app/ride-session';
import type { RideViewLoader } from '../app/ride-view-loader';
import type { RiderInputs } from '../ui/ride/rider-inputs';
import type { RiderTags } from '../ui/ride/rider-tags';
import type { SensorHub } from '../infra/sensors/hub';
import type { RunSensors } from '../infra/sensors/run-sensors';
import type { RunFrame } from '../app/run-session';
import type { SensorReadings } from '../app/sensor-readings';
import type { SettingsStore } from '../app/settings-store';
import type { SyncJournal } from '../infra/sync/journal';
import type { SyncSource } from '../infra/sync/client';
import type { TrainerController } from '../app/trainer-controller';
import type { WebBluetoothTrainer } from '../infra/sensors/ble/web-bluetooth';
import type { Workout } from '../domain/workout/model';
import type { HomeWorkoutsView } from '../ui/home/home-workouts-view';
import type { WorkoutControlsView } from '../ui/ride/workout-controls-view';
import type { WorkoutLibrary } from '../domain/workout/library';
import type { WorkoutSession } from '../app/workout-session';
import type { RemoteRiderView, WorldClient } from '../infra/net/world-client';
import type { KeyValueStore } from '../shared/util/key-value-store';
import type { Quality } from '../render/core/quality';
import type { LazyWorkoutEditor } from '../ui/editor/lazy-editor';
import type { setupRecap } from '../ui/recap/recap';
import type { setupRideMenu } from '../ui/ride/ride-menu';
import type { setupRiderProfile } from '../ui/devices/rider-profile';
import type { setupRouter } from '../ui/shared/router';
import type { setupTelemetry } from '../infra/telemetry/wiring';

/**
 * Ce que les modules de composition se passent : chacun crée ses objets, les range ici, et lit ceux des autres.
 * L'objet est rempli module après module (voir index.ts) ; un module ne lit tout de suite que ce que les modules
 * précédents ont rangé, le reste à l'usage (dans une fonction ou un écouteur).
 */
export interface Wiring {
  /** Le compte est connu et la première synchronisation passée (ou sans compte : tout de suite). Rangé par `account`. */
  accountSettled: Promise<void>;
  autoStart: AutoStart;
  blockLibrary: BlockLibrary;
  chooseWorkout: (value: string) => void;
  /** La surveillance du Zwift Cog, jointe aux rapports. */
  cog: CogDiagnostics;
  crowd: CrowdView;
  devices: DeviceManager;
  devicesView: DevicesView;
  editor: LazyWorkoutEditor;
  exporter: RideExport;
  follow: FollowSession;
  /** Un message passager dans le panneau du suivi du HUD. */
  followNotice: (text: string) => void;
  ftpChanged: () => void;
  grade: GradeController;
  group: GroupSession;
  home: HomeView;
  /** « Rouler » : du garage à la route, sans changer d'écran (composition/departure.ts). */
  departure: Departure;
  /** Le garage animé, pour le départ, avec la pose de départ de la caméra de la route ; posé par garage-kit.ts. */
  departureStage?: DepartureStage & { setChase(pose: ChaseStart | undefined): void; portal: GaragePortalScene };
  /** Ouvert quand le garage est à l'écran (ou n'y sera pas) : le portrait et la vue 3D de la sortie l'attendent. */
  garageGate: import('../shared/util/gate').Gate;
  /** Les coureurs en ligne, pour la porte du garage (composition/online.ts). */
  garageOnline?: DoorOnline;
  /** Le parcours montré à l'accueil vient de changer : l'affiche du garage suit (composition/garage.ts). */
  courseShown?: (course: import('../domain/course/network').CourseDef) => void;
  /** La séance retenue (ou la sortie libre) vient de changer : le tableau du garage suit (composition/garage.ts). */
  tripChanged?: () => void;
  homeWorkouts: HomeWorkoutsView;
  hub: SensorHub;
  hud: RideHud;
  journey: Journey;
  library: WorkoutLibrary;
  log: LogFn;
  manual: ManualControl;
  needTrainer: (text: string) => BlockReason;
  newBleTrainer: () => WebBluetoothTrainer;
  noControl: (what: string) => BlockReason;
  offerRecap: (done?: { workout: Workout; ftpW: number }) => void;
  params: URLSearchParams;
  /** L'inscription du service worker (build de production), ou `undefined` sans lui. Rangée par `platform`, lue par `update`. */
  swRegistration: Promise<ServiceWorkerRegistration | undefined>;
  /** Les repères de lecture des nouveautés. Rangés par `whatsnew`, lus par l'invitation à mettre à jour. */
  whatsNewMarks: import('../app/whats-new-marks').WhatsNewMarks;
  prefs: KeyValueStore;
  /** La tenue gardée du coureur (composition/wardrobe.ts). */
  wardrobe: import('../app/wardrobe-keeper').WardrobeKeeper;
  /** Refait le portrait du coureur dans cette tenue (composition/devices.ts). */
  dressPortrait: (kit?: import('../domain/progress/wardrobe/pieces').Paints) => void;
  /** Le carnet a changé : la pastille et l'écran Progression suivent (composition/progress.ts). */
  progressChanged: () => void;
  /** Les défis du carnet et leur écran ; absents tant que la progression n'est pas chargée. */
  challenges?: { states(): import('../domain/progress/challenges/challenges').ChallengeState[]; open(): void };
  /** La sortie en cours vient de s'écrire au carnet : un défi réussi s'annonce (composition/progress.ts). */
  progressLive: (rideId: string) => void;
  /** Pose les points de la sortie sur le récapitulatif, pour la période qu'il montre. */
  progressRecap: (fromMs: number, toMs: number) => void;
  /** Écrit au carnet ce que la sortie compte jusqu'ici, après ce qu'il a déjà entendu. */
  rideLogSettled: () => Promise<void>;
  /** Les zones cardiaques et leur fenêtre, chargées à la première demande. */
  heartRate: () => Promise<import('./heart-rate').HeartRate>;
  /** « Z3 » pour ce battement, si le coureur a importé ses zones cardiaques (composition/heart-rate.ts). */
  hrZone?: (bpm: number, sport: 'bike' | 'run') => string | undefined;
  quality: Quality;
  readFtp: () => number;
  readings: SensorReadings;
  recap: ReturnType<typeof setupRecap>;
  refreshWorkoutButtons: () => void;
  refreshWorkoutChoices: () => void;
  relief: number | undefined;
  renderDevices: () => void;
  /** Ce qui empêche de démarrer, selon le sport : trainer à vélo, tapis ou capteur de foulée en course (composition/trainer.ts). */
  refreshRideBlock: () => void;
  /** Course à pied (composition/run.ts) : en cours ?, son dernier pas, démarrer, arrêter. */
  runActive: () => boolean;
  runLive: () => { frame: RunFrame; climbM: number } | undefined;
  startRun: () => Promise<void>;
  stopRun: () => void;
  /** Un tapis ou un capteur de foulée répond (composition/devices.ts). */
  runDeviceConnected: () => boolean;
  /** La vue 3D montre le coureur ou le cycliste, selon le sport choisi et la sortie en cours. */
  applyFigure: () => void;
  rideControls: RideControlsView;
  rideMenu: ReturnType<typeof setupRideMenu>;
  /** Le tapis et le capteur de foulée, fusionnés en une lecture pour la course à pied (chargés à part, à la demande). */
  runSensors: () => Promise<RunSensors>;
  /** Le compte connecté (ou non), pour le carnet des sorties. Rangé par `ride-log`. */
  rideLogAccount: (user: { id: string } | undefined, adoptDevice: boolean) => void;
  ridePanel: RidePanel;
  rideSession: RideSession;
  rideViews: RideViewLoader;
  /** Les autres coureurs du monde où l'on roule (ceux d'un autre monde ne se voient pas et n'abritent pas). */
  ridersHere: () => RemoteRiderView[];
  riderInputs: RiderInputs;
  riderProfile: ReturnType<typeof setupRiderProfile>;
  riderTags: RiderTags;
  router: ReturnType<typeof setupRouter>;
  setState: (s: ConnectionState, detail?: string) => void;
  settings: SettingsStore;
  startRide: () => void;
  /** Démarre la sortie derrière un coureur qu'on rejoint : ses kilomètres se comptent depuis ce point. */
  startRideBehind: (pos: NetPosition) => void;
  stopRide: (resetTrainer?: boolean) => void;
  syncJournal: SyncJournal;
  /** Le trajet a peut-être changé de monde (autre parcours, coureur rejoint ailleurs) : la vue 3D se refait s'il le faut. */
  syncViewWorld: () => void;
  /** Ce que la synchronisation avec le compte porte : FTP et masse, séances, blocs, puis ce que les modules suivants y ajoutent (avant la première synchronisation, qui attend le réseau). */
  syncSources: SyncSource[];
  telemetry: ReturnType<typeof setupTelemetry>;
  trainerCtl: TrainerController;
  workoutControls: WorkoutControlsView;
  workoutSession: WorkoutSession;
  world: WorldClient;
}
