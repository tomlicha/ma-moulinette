import type { AutoStart } from '../app/auto-start';
import type { LanguageChoice } from '../app/language-choice';
import type { WallEntry } from '../app/ride-wall';
import type { ScreenRect } from '../render/core/canvas-clip';
import type { Band } from '../render/garage/garage-camera';
import type { PosterArt, WallPoster } from '../render/garage/ride-poster';
import type { DoorSign } from '../ui/calendar/calendar-model';
import type { DoorOnline, DoorState } from '../app/garage-door';
import type { DepartureStage } from '../app/garage-departure';
import type { Departure } from './departure';
import type { ChaseStart } from '../render/core/ride-feel';

import type { CogDiagnostics } from '../app/cog-diagnostics';
import type { LogFn } from '../shared/util/log';
import type { BackupAccount } from '../app/last-ride-backup';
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
import type { WorkoutCatalog } from '../app/workout-catalog';
import type { WebBluetoothTrainer } from '../infra/sensors/ble/web-bluetooth';
import type { Workout } from '../domain/workout/model';
import type { HomeWorkoutsView } from '../ui/home/home-workouts-view';
import type { WorkoutControlsView } from '../ui/ride/workout-controls-view';
import type { WorkoutLibrary } from '../domain/workout/library';
import type { WorkoutSession } from '../app/workout-session';
import type { RemoteRiderView, WorldClient } from '../infra/net/world-client';
import type { KeyValueStore } from '../shared/util/key-value-store';
import type { Quality } from '../render/core/quality';
import type { PackInfo } from '../render/riders/group-formation';
import type { LazyWorkoutEditor } from '../ui/editor/lazy-editor';
import type { setupRecap } from '../ui/recap/recap';
import type { setupRideMenu } from '../ui/ride/ride-menu';
import type { setupRiderProfile } from '../ui/devices/rider-profile';
import type { setupRouter } from '../ui/shared/router';
import type { setupTelemetry } from '../infra/telemetry/wiring';

/** La porte du garage vue par le panneau « Avec les amis » (composition/garage-kit.ts la tient, calendar-kit.ts l'affiche). */
export interface FriendsAtDoor {
  state(): DoorState;
  onChange(cb: () => void): () => void;
  join(slot: number): void;
  /** « Tous les coureurs » : le panneau « Rouler avec d'autres ». */
  everyone(): void;
  /** Le panneau s'est fermé : la porte aussi. Rend ce qui doit reprendre le focus (le mur le lui redonne, la caméra revenue). */
  closed(): HTMLElement | void;
}

/** La scène du garage vue par le mur des sorties (composition/garage-kit.ts la tient, ride-wall.ts s'en sert). */
export interface WallScene {
  /** Le dessin d'une affiche (render/garage/ride-art.ts), à la FTP du coureur. */
  art(courseId: string, workout: Workout): PosterArt;
  /** Les affiches du mur, gardées et reposées quand la scène renaît. */
  hang(posters: readonly (WallPoster | undefined)[]): void;
  /** Face au mur (la place des affiches est `band`), ou de retour au garage. */
  face(on: boolean, band?: Band): void;
  /** Où sont les quatre emplacements à l'écran (pixels CSS du garage). */
  places(): readonly (ScreenRect | null)[];
  /** Après chaque image dessinée. */
  onFrame(cb: () => void): void;
  /** « Brancher » : le matériel du vélo. */
  plug(): void;
}

/**
 * Ce que les modules de composition se passent : chacun crée ses objets, les range ici, et lit ceux des autres.
 * L'objet est rempli module après module (voir index.ts) ; un module ne lit tout de suite que ce que les modules
 * précédents ont rangé, le reste à l'usage (dans une fonction ou un écouteur).
 */
export interface Wiring {
  /** Le compte est connu et la première synchronisation passée (ou sans compte : tout de suite). Rangé par `account`. */
  accountSettled: Promise<void>;
  /** Le mode démo (application iPhone et iPad) a servi depuis l'ouverture : plus d'envoi automatique. */
  demoUsed?: boolean;
  autoStart: AutoStart;
  /** La langue de l'application sur cet appareil (composition/language.ts). */
  language: LanguageChoice;
  blockLibrary: BlockLibrary;
  /** Le calendrier des séances de groupe (composition/calendar.ts) : l'ouvrir, seul ou avec les amis ; l'enseigne de la porte ; y entrer. */
  calendar: { open(): void; openWithFriends(f: FriendsAtDoor, rendezvous?: boolean): void; today(): boolean; sign(): DoorSign | undefined; enter(id: string): void; onChange(cb: () => void): void; wallScene?: WallScene; openWall(f: FriendsAtDoor, at?: WallEntry): void };
  /** Les séances qu'on peut choisir : les miennes et les modèles (composition/workout.ts). */
  catalog: WorkoutCatalog;
  /** Une séance choisie par le cycliste (`\'\'` : la sortie libre) : son choix tient jusqu'au lendemain. */
  pickWorkout: (value: string) => void;
  /** La séance choisie est-elle celle du jour, et « puis mar. 29 : Seuil ». */
  planNotes: () => { today?: boolean; next?: string | undefined };
  todayChoice: { forget(value: string): void };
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
  departureStage?: DepartureStage & { setChase(pose: ChaseStart | undefined): void };
  /** La porte du garage ouverte sur le monde ; posée par garage-kit.ts. */
  doorWorld?: import('../app/door-world').DoorWorld;
  /** Une image du garage vient d'être dessinée : ce qui s'y entend (posé par sound-kit.ts, appelé par garage-kit.ts). */
  garageHeard?: (frame: import('../domain/garage/director').GarageFrame, seen: { lift: number; world: boolean; footfall: number }) => void;
  /** Ouvert quand le garage est à l'écran (ou n'y sera pas) : le portrait et la vue 3D de la sortie l'attendent. */
  garageGate: import('../shared/util/gate').Gate;
  /** Les coureurs en ligne, pour la porte du garage (composition/online.ts). */
  garageOnline?: DoorOnline;
  /** Le parcours montré à l'accueil vient de changer : l'affiche du garage suit (composition/garage.ts). */
  courseShown?: (course: import('../domain/course/network').CourseDef) => void;
  /** La barre « ta sortie » du garage (composition/trip-bar.ts) ; `start` : rien n'est branché, elle l'a proposé. */
  tripBar?: { refresh(): void; start(): boolean };
  /** La séance retenue (ou la sortie libre) vient de changer : le tableau du garage suit (composition/garage.ts). */
  tripChanged?: () => void;
  homeWorkouts: HomeWorkoutsView;
  hub: SensorHub;
  hud: RideHud;
  /** Remplit le HUD sans attendre son prochain rafraîchissement : l'écran Sortie ne s'ouvre pas sur des « – ». */
  renderHud: () => void;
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
  dressPortrait: (kits?: { bike: import('../domain/progress/wardrobe/pieces').Paints; run: import('../domain/progress/wardrobe/pieces').Paints }) => void;
  /** Le carnet a changé : la pastille et l'écran Progression suivent (composition/progress.ts). */
  progressChanged: () => void;
  /** Le vestiaire et son ancien écran (composition/progress-kit.ts) ; absent tant que la progression n'est pas chargée. */
  closet?: import('../app/garage-dressing').ClosetAccess & { openScreen(tab: 'outfit' | 'challenges'): void };
  /** Ouvre le vestiaire du garage ; faux si le garage n'est pas là (scène pas prête, accueil caché, départ). */
  openGarageWardrobe?: () => boolean;
  /** La vitrine des défis du garage, sur le défi `id` s'il est donné ; faux sans garage (l'écran des défis prend le relais). */
  openGarageShowcase?: (id?: string) => boolean;
  /** La fiche du coureur au garage ; faux sans garage (la fenêtre « Mon coureur » prend le relais). */
  openGarageRider?: () => boolean;
  /** Les défis du carnet et leur écran ; absents tant que la progression n'est pas chargée. */
  challenges?: { states(): import('../domain/progress/challenges/challenges').ChallengeState[]; open(): void };
  /** La sortie en cours vient de s'écrire au carnet : un défi réussi s'annonce (composition/progress.ts). */
  progressLive: (rideId: string) => void;
  /** La sortie en cours telle qu'elle est en mémoire, toutes les 5 s : la barre de niveau du HUD suit. */
  progressTally: (entry: import('../domain/progress/ride-entry').RideEntry) => void;
  /** Pose les points de la sortie sur le récapitulatif, pour la période qu'il montre. */
  progressRecap: (fromMs: number, toMs: number) => void;
  /** Écrit au carnet ce que la sortie compte jusqu'ici, après ce qu'il a déjà entendu. */
  rideLogSettled: () => Promise<void>;
  /** Les zones cardiaques et leur fenêtre, chargées à la première demande. */
  heartRate: () => Promise<import('./heart-rate').HeartRate>;
  /** « Z3 » pour ce battement, si le coureur a importé ses zones cardiaques (composition/heart-rate.ts). */
  hrZone?: (bpm: number, sport: 'bike' | 'run') => string | undefined;
  /** L'équilibre gauche/droite, dès qu'un capteur de puissance est connecté (composition/power-meter.ts, chargé à part). */
  balance?: () => import('../app/power-meter-link').BalanceReading | undefined;
  quality: Quality;
  /** Saison d'hiver : Montréal et Mont-Tremblant sous la neige (`winterOn`, composition/platform.ts). */
  winter: boolean;
  readFtp: () => number;
  readings: SensorReadings;
  recap: ReturnType<typeof setupRecap>;
  refreshWorkoutButtons: () => void;
  refreshWorkoutChoices: () => void;
  relief: number | undefined;
  /** Le parcours d'une sortie qui démarre : celui choisi sur l'accueil, ou celui du groupe qu'on attend (composition/ride.ts). */
  rideCourseId(): string;
  /** La distance enregistrée qu'une sortie qui démarre doit continuer : en attendant un groupe seulement, 0 sinon. */
  carriedRecordedM(): number;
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
  /** Le garage montre le cycliste ou le coureur à pied (composition/garage-kit.ts) ; absent tant que sa scène n'est pas là. */
  garageSport?: () => void;
  /** Le garage prend l'autre personnage (composition/garage-kit.ts) ; absent tant que sa scène n'est pas là. */
  garageCharacter?: (figure: import('../shared/figure').Figure) => void;
  /** Le sport du garage a changé : le personnage du garage (et le portrait) prennent la tenue de ce sport (composition/wardrobe.ts). */
  dressSport: () => void;
  rideControls: RideControlsView;
  rideMenu: ReturnType<typeof setupRideMenu>;
  /** Le tapis et le capteur de foulée, fusionnés en une lecture pour la course à pied (chargés à part, à la demande). */
  runSensors: () => Promise<RunSensors>;
  /** Le compte connecté (ou non), pour le carnet des sorties. Rangé par `ride-log`. */
  rideLogAccount: (user: { id: string } | undefined, adoptDevice: boolean) => void;
  /** Le compte (ou son absence), pour la sauvegarde de la dernière sortie. Rangé par `last-ride`. */
  lastRideAccount: (account: BackupAccount) => void;
  /** L'identifiant du compte connecté (`undefined` : visiteur), rangé par `account`. */
  accountUserId?: string;
  /** Les pièces du vestiaire que le serveur réserve à ce compte (`User.pieces`). */
  accountPieces?: readonly string[];
  /** Les comptes qui offrent une pièce à qui roule avec eux (`User.meetGifts`). */
  accountMeetGifts?: Readonly<Record<string, readonly string[]>>;
  ridePanel: RidePanel;
  rideSession: RideSession;
  rideViews: RideViewLoader;
  /** Les autres coureurs du monde où l'on roule (ceux d'un autre monde ne se voient pas et n'abritent pas). */
  ridersHere: () => RemoteRiderView[];
  /** Le meneur de la séance de groupe à repérer dans la vue (`composition/online.ts`) ; `undefined` : personne. */
  leaderSlot: () => number | undefined;
  /** Balade : ce qui multiplie la puissance de la simulation (composition/group-ride-kit.ts). */
  boost?: () => number;
  /** Un segment se chronomètre : pas d'aspiration (composition/segments-kit.ts). */
  segmentTiming?: () => boolean;
  /** Mon maillot de record ; posé dès que j'en ai porté un, pour que la tenue se remette quand je le perds (composition/jersey-kit.ts). */
  ownJersey?: () => import('../domain/segments/jerseys').JerseyKind | undefined;
  /** Rhabille le personnage du garage (composition/garage-kit.ts) ; absent tant que sa scène n'est pas là. */
  garageRedress?: () => void;
  /** Le maillot enfilé le temps du segment en cours (composition/segments-kit.ts) ; la route et la salle suivent. */
  segmentJersey?: () => import('../domain/segments/jerseys').JerseyKind | undefined;
  segmentJerseyChanged?: () => void;
  /** Un temps vient de partir : les maillots ont pu changer (composition/jersey-kit.ts). */
  recordsChanged?: () => void;
  /** La séance de groupe qui roule, pour le peloton de la vue ; `undefined` hors groupe. */
  packInfo: () => PackInfo | undefined;
  riderInputs: RiderInputs;
  riderProfile: ReturnType<typeof setupRiderProfile>;
  /** Masse, FTP, allure ou sport ont pu changer : l'étiquette du coureur au garage et sa fiche suivent. */
  riderChanged: () => void;
  /** La roulette des valeurs, au tactile (une seule pour la page). */
  wheel: ReturnType<typeof import('../ui/shared/wheel-picker').setupWheel>;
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
