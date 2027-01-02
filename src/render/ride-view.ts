import { tr } from '../shared/i18n/tr';
import * as THREE from 'three/webgpu';
import type { Journey } from '../domain/sim/journey';
import { capPixelRatio } from './core/pixel-cap';
import { createRenderer, gpuLabel, type Backend } from './core/renderer';
import { ambianceFor, type Mood } from './core/ambiance';
import { bikeBuildOf, type BikeBuild } from '../domain/progress/wardrobe/bike-model';
import { boardingLookY, cosmicVeil, rideSwell } from './world/cabins/ride-envelope';
import { loadBike, loadRiderAssets, loadRunnerAvatar, type RiderAssets } from './core/assets';
import type { Figure as Character } from '../shared/figure';
import { Rider } from './riders/rider';
import type { Kit } from './core/region-material';
import { Runner, runnerSteps } from './riders/runner';
import type { Gait } from '../domain/run/energetics';
import { OthersLayer, type RiderTag } from './riders/others';
import { isParked } from '../domain/progress/wardrobe/look';
import { GroupFormation, type PackInfo } from './riders/group-formation';
import { chasePull, PACK_BACK_M, PACK_UP_M } from './core/chase-pack';
import { LeaderMarker } from './riders/leader-marker';
import type { LeaderBeacon } from './riders/leader-sight';
import { Traffic } from './riders/traffic';
import { lookYaw } from './riders/head-look';
import { CornerLean, poseOnRoad, steerOf } from './riders/road-pose';
import { chaseLane } from './core/chase-lane';
import { heardAround, nearby, type NearbyRiders } from './riders/others-model';
import type { HeardRider } from '../domain/sound/passers';
import type { Surroundings } from '../domain/sound/places';
import type { RemoteRiderView } from '../infra/net/world-client';
import { Background, BackgroundStopped } from '../shared/util/background';
import { releaseGroundWear } from './world/ground-wear';
import { bakedVariant, loadBakedWorld, startFileName, type BakedWorld } from './world/baked-world';
import { TextureBakeJob } from './world/texture-bake-job';
import { buildWorldSteps, CAMERA_FAR_M, WORLD_HIGH, WORLD_LOW, type World } from './world/world';
import { loadRealTerrain } from './world/real-terrain';
import { ASPHALT_LIFT_M, DEFAULT_RELIEF, forwardOf, ROAD_HALF, sideOf, WorldLayout } from './world/world-layout';
import { IntervalGates } from './world/interval-gate';
import { SurroundingsProbe } from './world/surroundings';
import { WinterMask } from './world/winter';
import { CHASE_BACK_M, CHASE_UP_M, chaseStart, fovFor, FOV_BASE, LOOK_AHEAD_M, lookHeight, pelvisSway, SEATED_STATE, standingStep, type ChaseStart, type StandingState } from './core/ride-feel';
import { upcomingGates } from '../domain/workout/gate';
import type { WorkoutRunner, WorkoutState } from '../domain/workout/runner';
import type { Surface } from '../domain/course/velodrome-track';
import { clipCanvas, type ScreenRect } from './core/canvas-clip';
import { DrawPacer } from './core/draw-pacer';
import { minPixelRatioFor, pixelRatioFor, type Quality } from './core/quality';
import { compileOverlapped } from './core/pipeline-compiler';
import { boundsSteps, compileLatentLots, compileNearbyLots, compileRest, compileUnseen, type Compiler } from './core/precompile';
import { GpuTaskQueue } from './core/gpu-task-queue';
import { overFrames } from './core/over-frames';
import { renderInChunks } from './core/first-render';
import { renderWithSingleMatrixPass } from './core/single-matrix-pass';
import { ResolutionGovernor } from './core/resolution-governor';
import { ShadowRelief, type ShadowLevel } from './core/shadow-relief';
import { loadResolutionMemory, saveResolutionMemory } from './core/resolution-memory';
import type { WorldAnchor } from '../domain/garage/portal';
import { anchorAt, type DepartureFrame } from './ride-departure';
import { FrameCadence } from './core/frame-cadence';
import { SmoothDistance } from './core/smooth-distance';
import { groundedStep } from './riders/garage-pose';

export type { Quality } from './core/quality';

/** Perte du GPU : pilote réinitialisé, mémoire reprise par le système, onglet longtemps en arrière-plan… */
export interface GpuLoss {
  api: string;
  message: string;
}

export interface ViewState {
  /** Distance parcourue donnée par la simulation, en m. */
  distanceM: number;
  speedKmh: number;
  cadenceRpm: number;
  /** Puissance mesurée, en W, et FTP du coureur, en W (0 : inconnu). Servent à repérer la danseuse. */
  powerW: number;
  ftpW: number;
  /** Course à pied : pas par minute et allure (arrêt, marche, course) qui animent le coureur. */
  stepCadenceSpm?: number;
  gait?: Gait;
}

/** Qui avance dans le monde : le cycliste ou le coureur à pied. */
export type Figure = 'bike' | 'run';

export interface RenderStats {
  backend: Backend;
  fps: number;
  frameP50Ms: number;
  frameP95Ms: number;
  /** La plus longue image de la fenêtre (ms) : un gel. */
  frameMaxMs: number;
  triangles: number;
  drawCalls: number;
  /** Densité de pixels de l'image (la résolution dynamique la fait varier). */
  pixelRatio: number;
  /** Position du cycliste sur le parcours (m). */
  distanceM: number;
  /** Ce que cette vue dessine : parcours, qualité, décor de Noël (ils changent les coûts, donc les mesures). */
  course: string;
  quality: Quality;
  christmas: boolean;
  /** Les ombres sont dessinées (faux sur un appareil à la peine). */
  shadows: boolean;
  /** La vue est à la cadence régulière de 30 images par seconde. */
  halved: boolean;
  /** Le GPU de la vue (fabricant, architecture, modèle quand le navigateur le donne) ; absent s'il ne dit rien. */
  gpu?: string;
}

/** Calcul des coureurs proches, en ms. */
/** Jusqu'où, autour du départ, les lots d'instances se préparent avant le reste du monde, en m. */
const FIRST_LOTS_REACH_M = 350;
const NEARBY_EVERY_MS = 250;
/** Place des coureurs pour le son, en ms : au rythme de la sortie. */
const TRAFFIC_EVERY_MS = 100;
/** Ce qui entoure le joueur, pour le son, en ms : le pays change lentement. */
const SURROUNDINGS_EVERY_MS = 500;
const FRAME_WINDOW = 240;
const STATS_EVERY_MS = 500;
/** Lancement de la sortie : le décor se prépare encore, une baisse de netteté n'est pas retenue (voir `graceMs`). */
const LAUNCH_GRACE_MS = 30_000;
/** Plafond du pas de temps d'animation : un onglet qui reprend ne doit pas téléporter le cycliste. */
const MAX_DT_S = 0.1;
/** Position latérale du coureur quand il ne double personne : voie de droite (le côté négatif de l'axe latéral), à côté de la ligne centrale. */
const LANE_M = -1.6;
/** Raideur du suivi du cap, en 1/s : le cycliste tourne dans un carrefour sans à-coup. */
const HEADING_RATE = 5;
/**
 * En cabine, au milieu du trajet (`rideSwell`), la caméra prend du recul, monte à peine et tourne un peu autour de la
 * cabine (sans atteindre ses arceaux de derrière, à 34° de l'axe) ; aux deux bouts elle est la caméra de poursuite. Elle
 * reste basse et regarde presque à plat : les étoiles occupent le haut de l'image, et le cycliste reste au-dessus du
 * bandeau du HUD (le quart du bas sur un téléphone couché). Par genre de cabine : recul et montée ajoutés (m), hauteur
 * du point visé au-dessus du cycliste aux bouts et au milieu (m), et tour (rad).
 */
const CABIN_CAMERA = {
  lift: { backM: 3.6, upM: 0.4, lookM: 0.4, lookMidM: 1.2, orbitRad: 0.3 },
  cable: { backM: 2.2, upM: 0.3, lookM: -2.5, lookMidM: 0.5, orbitRad: 0.3 },
};

const wrapPi = (a: number) => {
  let x = (a + Math.PI) % (2 * Math.PI);
  if (x < 0) x += 2 * Math.PI;
  return x - Math.PI;
};

/** Le modèle à pied d'un autre coureur : son écusson et ses poses se calculent une étape par image, la vue à l'écran. */
async function loadRunnerInSteps(figure: Character): Promise<THREE.Group> {
  const avatar = await loadRunnerAvatar(figure);
  await overFrames(runnerSteps(avatar));
  return avatar;
}

const percentile = (sorted: number[], p: number) =>
  sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]! : 0;

/** Vue 3D de la sortie : monde, cycliste et caméra de poursuite pilotés par l'état de la simulation. */
export class RideView {
  onStats?: (s: RenderStats) => void;
  /** La densité de pixels a changé (résolution dynamique) : nouvelle valeur, en pixels par pixel CSS. */
  onResolution?: (pixelRatio: number) => void;
  /** Le canevas a changé de taille, donc il est effacé : qui n’y dessine qu’une image (la porte du garage) la refait. */
  onCanvasCleared?: () => void;
  /** Choisit la densité de pixels d'après le temps des images ; absent si la résolution est fixée (`?resolution=fixed`). */
  private readonly governor?: ResolutionGovernor;
  /** Retire les ombres quand la machine reste lente au plancher de résolution ; absent avec la résolution fixée. */
  private readonly relief?: ShadowRelief;
  /** Les ombres viennent d'être retirées. */
  onShadowsOff?: () => void;
  /** Les ombres sont allégées (premier palier). */
  onShadowsReduced?: () => void;
  /** La vue vient de passer à 30 images par seconde régulières. */
  onHalved?: () => void;
  private halved = false;
  private pacer = new DrawPacer();
  /**
   * Appelée une fois si le GPU est perdu : la vue ne dessine plus et ne peut pas reprendre (three.js ne recrée pas ses
   * ressources). À l'appelant de la jeter et d'en construire une autre, sur un canevas neuf.
   */
  onLost?: (loss: GpuLoss) => void;
  /** Noms des autres coureurs proches avec leur place à l'écran, à chaque image (pixels CSS du canevas). */
  onTags?: (tags: RiderTag[]) => void;
  /** Où chercher le meneur de la séance de groupe quand il est hors de vue, à chaque image ; `undefined` : rien à montrer. */
  onLeader?: (beacon: LeaderBeacon | undefined) => void;
  /** Coureurs proches devant et derrière le joueur, quatre fois par seconde. */
  onNearby?: (n: NearbyRiders) => void;
  private lastNearby = 0;
  /** Les autres coureurs, là où l'image les montre, dix fois par seconde. */
  onTraffic?: (riders: HeardRider[]) => void;
  private lastTraffic = 0;
  /** Ce qui entoure le joueur (forêt, ville, eau), pour le son, deux fois par seconde. */
  onSurroundings?: (around: Surroundings) => void;
  private lastSurroundings = 0;
  private probe?: SurroundingsProbe;
  private heardAt?: { x: number; z: number; around: Surroundings };
  private lost?: GpuLoss;
  /** Reste du relief et du décor, complété en tâche de fond après la première image ; arrêté avec la vue. */
  private readonly fill = new Background();
  /** Les compilations WebGPU en vol : le moteur ne peut être détruit avant leur résolution. */
  private readonly gpuTasks = new GpuTaskQueue();
  /** Interface suivie par toutes les précompilations de cette vue. */
  private readonly compiler: Compiler = { compileAsync: (object, camera, scene) => this.compileGpu(object, camera, scene) };

  private readonly camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.3, CAMERA_FAR_M);
  private readonly layout: WorldLayout;
  private readonly rider: Rider;
  /** Le coureur à pied, construit à la première course (son modèle se charge et ses poses se calculent à ce moment-là). */
  private runner?: Runner;
  /** La tenue de course, gardée pour le coureur qui n'est pas encore chargé. */
  private runKit?: Kit;
  private runnerLoading = false;
  private figure: Figure = 'bike';
  /** Le personnage du joueur (src/shared/figure.ts), cycliste et coureur à pied. */
  private character: Character;
  /** La monture montée, ou en train de l'être. */
  private bikeBuild: BikeBuild = 'road';
  private readonly others: OthersLayer;
  private readonly traffic = new Traffic(LANE_M);
  /** Écart à l'axe du joueur, en m : `LANE_M`, plus à gauche le temps d'un dépassement. */
  private lane = LANE_M;
  /** Écart à l'axe autour duquel la caméra de poursuite se place : il suit `lane` de loin. */
  private cameraLane = LANE_M;
  private othersSource: () => readonly RemoteRiderView[] = () => [];
  private leaderSource: () => number | undefined = () => undefined;
  private packSource: () => PackInfo | undefined = () => undefined;
  private readonly formation = new GroupFormation();
  /** Part du recul de la caméra en peloton (`chase-pack`), 0 à 1. */
  private packPull = 0;
  private readonly leader = new LeaderMarker();
  private readonly sky: THREE.Mesh;
  private readonly world: World;
  private mood: Mood = 'day';
  private readonly gates: IntervalGates;
  private readonly frameTimes: number[] = [];
  private readonly resizeObserver: ResizeObserver;

  private state: ViewState = { distanceM: 0, speedKmh: 0, cadenceRpm: 0, powerW: 0, ftpW: 0 };
  private readonly shownDistance = new SmoothDistance();
  private get dist() {
    return this.shownDistance.distanceM;
  }
  private lastFrame = 0;
  private readonly cadence = new FrameCadence();
  private lastStats = 0;
  /** Le GPU que le navigateur a donné à cette vue, relevé une fois (voir `gpuLabel`). */
  readonly gpu: string | undefined;
  private raf = 0;
  private active = true;
  private cameraReady = false;
  private heading = 0;
  private headingReady = false;
  private readonly cornerLean = new CornerLean();
  private standing: StandingState = SEATED_STATE;
  private fov = FOV_BASE;
  /** Ce qui a servi à construire le monde, repris dans les mesures (`RenderStats`). */
  private drawn_ = { quality: 'high' as Quality, christmas: false, winter: false };

  private constructor(
    private readonly renderer: THREE.WebGPURenderer,
    readonly backend: Backend,
    private readonly canvas: HTMLCanvasElement,
    private readonly journey: Journey,
    quality: Quality,
    dynamicResolution: boolean,
    assets: RiderAssets,
    private readonly scene: THREE.Scene,
    layout: WorldLayout,
    world: World,
    mine: { character: Character; assets: RiderAssets } = { character: 'm', assets },
  ) {
    this.gpu = gpuLabel(renderer);
    this.character = mine.character;
    this.rider = new Rider(mine.assets);
    this.layout = layout;
    this.sky = world.sky;
    this.world = world;
    this.gates = new IntervalGates(journey, this.layout);
    this.others = new OthersLayer(assets, layout, LANE_M, loadRiderAssets, undefined, loadRunnerInSteps, (o) => this.prepare(o), loadBike);
    this.scene.add(this.rider.group, this.others.group, this.gates.group, this.leader.object);
    const pixelRatio = pixelRatioFor(quality, window.devicePixelRatio);
    capPixelRatio(renderer);
    renderer.setPixelRatio(pixelRatio);
    if (dynamicResolution) {
      this.governor = new ResolutionGovernor({
        max: pixelRatio,
        min: minPixelRatioFor(quality),
        memory: loadResolutionMemory(pixelRatio),
        remember: saveResolutionMemory,
        epochOffsetMs: Date.now() - performance.now(),
        graceMs: LAUNCH_GRACE_MS,
      });
      renderer.setPixelRatio(this.governor.ratio); // part de la densité qui a tenu, si l'appareil la connaît
      this.relief = new ShadowRelief();
      if (this.relief.off) this.applyShadows('off'); // appris lors d'une sortie précédente : avant toute préparation
    }

    this.resizeObserver = new ResizeObserver(() => this.resize());
    addEventListener('resize', this.onWindowResize); // écran masqué : le canevas ne change pas, la fenêtre si (rotation)
    this.resizeObserver.observe(canvas);
    this.resize();
    this.place(0, 0);
  }

  /**
   * Crée la vue sans bloquer la page : le monde (relief, route, décor autour du départ) se construit par petites
   * tranches dans `background`, entre lesquelles le navigateur traite clics et affichage. La vue ne dessine rien avant
   * d'être complète. `background.hurry()` accélère la fin quand l'écran de sortie s'ouvre avant.
   */
  static async create(
    canvas: HTMLCanvasElement,
    journey: Journey,
    opts: {
      forceWebGL?: boolean;
      quality?: Quality;
      relief?: number;
      /** Baisse la densité de pixels quand les images tardent, la remonte quand tout va bien (défaut : oui). */
      dynamicResolution?: boolean;
      /** Scénarios de bout en bout : ne redessiner la scène que toutes les `drawEveryMs` (voir `DrawPacer`). */
      drawEveryMs?: number;
      /** Le monde précalculé de la saison ; sans lui, la vue charge celui de la saison si l'application en a un (`{}` : le calculer). */
      baked?: BakedWorld;
      /** Décorer le monde pour Noël (`isChristmasSeason`). */
      christmas?: boolean;
      /** Montréal et Mont-Tremblant sous la neige (`isWinterSeason`). */
      winter?: boolean;
      /** Avancement de la préparation (0 à 1) et l'étape en cours, pour l'écran de chargement. */
      onProgress?: (done: number, step: string) => void;
      /** Le personnage du joueur (défaut : le cycliste d'origine). */
      character?: Character;
    } = {},
    background = new Background(),
  ): Promise<RideView> {
    const quality = opts.quality ?? 'high';
    // Parts de chaque étape dans l'attente totale, d'après les mesures (docs/audit/2026-11-16/mesure-demarrage.md).
    const progress = opts.onProgress ?? (() => {});
    progress(0, tr('Relief du parcours'));
    // Le monde précalculé de la saison arrive pendant que le plan se calcule ; sans lui, le monde se calcule.
    const bakedLoading = opts.baked
      ? Promise.resolve(opts.baked)
      : Promise.all([
          loadBakedWorld(bakedVariant(opts.winter ?? false, opts.christmas ?? false)),
          // Le sol des abords du départ de la course, s'il est précalculé ; sans lui, il se calcule.
          journey.course ? loadBakedWorld(startFileName(journey.course.id)) : Promise.resolve({} as BakedWorld),
        ]).then(([season, start]): BakedWorld => ({ ...season, ...start }));
    // Les textures du sol (bruit, usure de la route et du pré) se calculent dans un worker pendant le plan du monde : 2,4 s de moins sur la page d'un Pixel 9.
    const textures = new TextureBakeJob({ scale: (quality === 'high' ? WORLD_HIGH : WORLD_LOW).wearScale, roadWidthM: 2 * ROAD_HALF });
    // Le moteur et les modèles arrivent pendant que le monde se construit.
    const terrain = loadRealTerrain(); // téléchargé en même temps que le moteur et les modèles
    const ready = Promise.all([
      createRenderer(canvas, opts.forceWebGL).then((r) => (performance.mark('ride:gpu'), r)),
      // Les deux personnages : le cycliste d'origine (les autres coureurs, Richard), la cycliste (Marie), et l'un d'eux est le joueur.
      Promise.all([loadRiderAssets('m'), loadRiderAssets('f')]).then((a) => (performance.mark('ride:assets'), a)),
    ]);
    ready.catch(() => {}); // une erreur est relevée plus bas ; pas de rejet orphelin si la construction échoue d'abord
    await terrain; // le monde se construit d'après le relief mesuré
    const layout = await background.run(WorldLayout.build(journey.world, opts.relief ?? DEFAULT_RELIEF));
    performance.mark('ride:layout');
    await textures.settled;
    textures.install();
    progress(0.29, tr('Coureur et moteur 3D'));
    const [{ renderer, backend }, [assets, womanAssets]] = await ready;
    const character = opts.character ?? 'm';
    performance.mark('ride:renderer');
    // Perte du GPU pendant la construction : on finit quand même (les appels sur un moteur perdu ne font rien), puis on
    // échoue, pour que l'appelant reprenne sur un canevas neuf. Après, c'est la vue qui prévient (`onLost`).
    // eslint-disable-next-line prefer-const -- lu par `onDeviceLost`, affecté après la construction du monde
    let view: RideView | undefined;
    let lostEarly: GpuLoss | undefined;
    const base = renderer.onDeviceLost.bind(renderer);
    renderer.onDeviceLost = (info) => {
      base(info); // journalise et arrête les rendus de three.js
      const loss = { api: info.api, message: info.message };
      if (view) view.handleLoss(loss);
      else lostEarly ??= loss;
    };
    progress(0.31, tr('Routes, villages et décor'));
    const scene = new THREE.Scene();
    const world = await background.run(buildWorldSteps(layout, scene, { ...(quality === 'high' ? WORLD_HIGH : WORLD_LOW), christmas: opts.christmas ?? false, winter: opts.winter ?? false, baked: await bakedLoading }, assets, womanAssets));
    performance.mark('ride:world');
    progress(0.44, tr('Abords du départ'));
    view = new RideView(renderer, backend, canvas, journey, quality, opts.dynamicResolution ?? true, assets, scene, layout, world, {
      character,
      assets: character === 'f' ? womanAssets : assets,
    });
    view.drawn_ = { quality, christmas: opts.christmas ?? false, winter: opts.winter ?? false };
    view.pacer = new DrawPacer(opts.drawEveryMs);
    // Avant la première image, seulement les abords du départ ; le reste du relief et du décor (jusqu'à 1,2 km) suit en
    // tâche de fond, sans presser, même si l'écran de sortie est ouvert : il ne doit pas voler d'images.
    await background.run(world.primeSteps(view.p.x, view.p.z, true));
    performance.mark('ride:prime');
    progress(0.6, tr('Lumières et matériaux'));
    // Shaders compilés d'avance, la caméra posée comme à la première image (seul ce qu'elle voit est compilé) : sinon le
    // premier `render()` les compile tous d'un coup et fige la page à l'ouverture de la sortie. `compileAsync` construit
    // les matériaux objet par objet en rendant la main entre deux, et crée les pipelines de façon asynchrone.
    view.follow(0);
    world.placeCabins(view.p); // sinon les cabines, encore toutes visibles, se prépareraient de l'autre bout du monde
    await background.run(boundsSteps(scene)); // les sphères englobantes que `compileAsync` calculerait d'un bloc
    const compiled = (e: ProgressEvent) => progress(0.6 + (0.3 * e.loaded) / Math.max(1, e.total), tr('Lumières et matériaux'));
    await compileOverlapped(renderer, () => view.compileGpu(scene, view.camera, null, compiled)).catch((e: unknown) => console.warn('rendu 3D : précompilation des shaders impossible', e));
    performance.mark('ride:compile');
    if (lostEarly) {
      view.dispose();
      throw new GpuLostError(lostEarly);
    }
    progress(0.9, tr('Première image'));
    view.raf = requestAnimationFrame((t) => view.frame(t));
    view.warmUpWhenIdle();
    void view.fill
      .run(world.fillSteps(view.p.x, view.p.z))
      .then(() => view.compileTheRest())
      .catch((e: unknown) => {
        if (!(e instanceof BackgroundStopped)) console.warn('rendu 3D : décor lointain incomplet', e);
      });
    return view;
  }

  /**
   * `compileAsync` ne prépare ni les ombres ni la passe de sortie (tons et couleurs vers l'écran) : elles se compilent au
   * premier rendu, d'un bloc. Si l'écran de sortie n'est pas encore ouvert, on fait ce premier rendu dans un temps mort
   * de la page (canevas masqué, rien ne s'affiche) : l'ouverture n'a plus rien à compiler.
   */
  private warmUpWhenIdle() {
    let done!: () => void;
    let fail!: (e: Error) => void;
    this.warmed = new Promise<void>((ok, ko) => ((done = ok), (fail = ko)));
    this.warmed.catch(() => {}); // personne ne l'attend peut-être
    let ran = false;
    const warm = () => {
      if (ran) return;
      ran = true;
      if (this.disposed || this.lost) return fail(new Error('vue 3D jetée avant sa préparation'));
      if (this.drawn) return done();
      // La sortie n'a pas encore dessiné : on fait ce que compilerait sa première image, par tranches (quelques objets à
      // la fois, les autres masqués) pour ne pas figer la page d'un bloc. Les images n'attendent pas : rien ne se dessine
      // pendant ce temps (`warming`).
      this.follow(0);
      this.warming = true;
      renderInChunks(
        this.scene,
        () => renderWithSingleMatrixPass(this.renderer, this.scene, this.camera),
        () => new Promise((resolve) => setTimeout(resolve, 0)),
        () => !this.disposed && !this.lost && !this.drawn,
      ).then(() => {
        this.warming = false;
        if (this.disposed || this.lost) return fail(new Error('vue 3D jetée avant sa préparation'));
        performance.mark('ride:warm');
        done();
      }, (e: Error) => {
        this.warming = false;
        fail(e);
      });
    };
    this.warmNow = warm;
    if (typeof requestIdleCallback === 'function') requestIdleCallback(warm, { timeout: 3000 });
    else setTimeout(warm, 500);
  }

  /** Le premier rendu se fait par tranches, des objets masqués : aucune image ne se dessine avant la fin. */
  private warming = false;
  private warmed: Promise<void> = Promise.resolve();
  private warmNow: () => void = () => {};

  /**
   * Le monde est prêt à être montré sans rien compiler : construit, programmes compilés, et la première passe faite
   * (ombres, passe de sortie). Fait cette passe tout de suite si elle attendait un temps mort. Rejette si la vue est jetée
   * ou perdue avant.
   */
  prepared(): Promise<void> {
    this.warmNow();
    return this.warmed;
  }

  /**
   * La pose de la caméra de poursuite, relative au coureur, à la première image de la prochaine sortie (au point 0 du
   * trajet) : le garage termine son plan exactement là (docs/superpowers/specs/2026-12-08-garage-vers-sortie-design.md).
   */
  departurePose(): ChaseStart {
    const y = (d: number) => {
      const pt = this.journey.pointAt(d);
      return this.layout.roadY(pt.edgeId, pt.y, pt.x, pt.z) + this.layout.surfaceAt(pt.x, pt.z, this.surfAhead).lift;
    };
    return chaseStart(y(0), y(LOOK_AHEAD_M));
  }

  /**
   * Une sortie repart du point 0 du trajet : la prochaine image y pose le coureur, son cap et la caméra d'un coup, sans
   * glisser depuis la pose d'avant (préchauffage, sortie précédente, autre point de départ).
   */
  snapCamera(): void {
    this.shownDistance.reset();
    this.state = { ...this.state, distanceM: 0 };
    this.cameraReady = false;
    this.headingReady = false;
    this.cornerLean.reset();
    this.rider.gaze.reset();
    this.grounded = this.groundTarget;
  }

  /** Ce qui entoure ce point du trajet, pour le son : ici en roulant, au départ derrière la porte du garage. */
  surroundingsAt(distanceM: number): Surroundings {
    const at = this.journey.pointAt(distanceM);
    const night = (this.journey.course?.ambiance ?? 'day') === 'night';
    // Le garage le demande à chaque image, pour un départ qui ne bouge pas.
    if (this.heardAt?.x === at.x && this.heardAt.z === at.z && this.heardAt.around.night === night) return this.heardAt.around;
    this.probe ??= new SurroundingsProbe(this.layout, WinterMask.of(this.layout, this.drawn_.winter));
    const around = this.probe.at(at.x, at.z, at.y, at.heading, night);
    this.heardAt = { x: at.x, z: at.z, around };
    return around;
  }

  /** Le cycliste attend au départ, pied à terre : la part posée, et celle qu'elle rejoint. */
  private grounded = 0;
  private groundTarget = 0;

  setGrounded(on: boolean): void {
    this.groundTarget = on ? 1 : 0;
  }

  /** Le départ du garage dessine la route (`drawDeparture`) ; densité de pixels d'avant, rendue à la fin. */
  private departing: { ratio: number; near: number } | undefined;

  /**
   * La place de l'avatar à la première image de la sortie (point 0, couloir et surface compris, cap de la route) : le
   * garage s'y ancre (docs/superpowers/specs/2026-12-08-porte-sur-le-monde-design.md).
   */
  departureAnchor(distanceM = 0): WorldAnchor {
    const pt = this.journey.pointAt(distanceM);
    // Au départ : le couloir de départ, pas celui où la sortie d'avant s'est arrêtée (un dépassement) : la vue le garde jusqu'au passage.
    if (!distanceM) {
      this.setLane(this.laneOf(pt.edgeId));
      this.cameraLane = this.laneOf(pt.edgeId);
    }
    const a = anchorAt(pt, this.laneOf(pt.edgeId), 0);
    return { ...a, y: this.layout.roadY(pt.edgeId, pt.y, pt.x, pt.z) + this.layout.surfaceAt(a.x, a.z, this.surf).lift };
  }

  /**
   * Une image du départ du garage, dessinée tout de suite : le monde s'anime (autres coureurs, décor), mais la caméra et
   * l'avatar sont ceux du garage ramenés dans le monde, et la sortie n'avance pas. La boucle propre de la vue reste
   * arrêtée (`setActive(false)`) ; les deux scènes en 1:1 (mesure du 8/12, docs/performance.md). `clip` : la seule partie
   * de la fenêtre que le garage laisse voir ; sans lui, tout se dessine.
   */
  drawDeparture(f: DepartureFrame, dtS: number, clip?: ScreenRect): void {
    if (this.lost || this.disposed) return;
    if (!this.departing) {
      this.departing = { ratio: this.renderer.getPixelRatio(), near: this.camera.near };
      this.renderer.setPixelRatio(1);
      this.pacer.invalidate(); // le canevas est effacé : la première image se dessine
    }
    const dt = Math.min(Math.max(0, dtS), MAX_DT_S);
    const running = this.figure === 'run' && this.runner;
    const group = running ? this.runner!.group : this.rider.group;
    const above = ASPHALT_LIFT_M;
    const r = f.rider;
    this.p.set(r.position.x, r.position.y, r.position.z);
    this.heading = r.heading;
    const fw = forwardOf(r.heading);
    group.visible = r.visible;
    group.position.set(this.p.x, this.p.y + above, this.p.z);
    group.lookAt(this.p.x + fw.x * 2, this.p.y + above, this.p.z + fw.z * 2);
    if (running) this.runner!.animate(dt, r.cadenceRpm, r.speedMs > 0.3 ? 'run' : 'stand', r.speedMs);
    else this.rider.animate(dt, r.cadenceRpm, r.speedMs, false, (this.grounded = r.grounded));
    const riders = this.othersSource();
    const lanes = this.traffic.update(dt, { point: this.journey.pointAt(0), speedMs: 0 }, riders.filter((r) => !isParked(r)));
    this.traffic.holdSelf();
    this.others.place(dt, riders, this.p, lanes.others, undefined, (slot) => this.traffic.driftOf(slot));
    this.leader.object.visible = false; // pas de meneur à signaler hors de la sortie
    const mood = this.journey.course?.ambiance ?? 'day';
    if (mood !== this.mood) {
      this.mood = mood;
      this.world.setAmbiance(ambianceFor(mood));
    }
    this.world.setRide(r.speedMs, undefined);
    this.world.update(dt, this.p);
    const c = f.camera;
    this.camera.position.set(c.position.x, c.position.y, c.position.z);
    this.camera.lookAt(c.target.x, c.target.y, c.target.z);
    if (Math.abs(this.camera.fov - c.fovDeg) > 1e-6 || this.camera.near !== c.near) {
      this.camera.fov = c.fovDeg;
      this.camera.near = c.near;
      this.camera.updateProjectionMatrix();
    }
    this.sky.position.copy(this.camera.position);
    this.world.weather(this.camera.position, this.mood);
    this.camera.updateMatrixWorld();
    if (!this.pacer.due(performance.now())) return;
    clipCanvas(this.renderer, clip);
    renderWithSingleMatrixPass(this.renderer, this.scene, this.camera);
  }

  /**
   * Le passage : la boucle de la vue reprend au point 0, la caméra déjà sur sa poursuite (pas de `snapCamera`, qui la
   * reposerait d'un coup), l'avatar visible. La densité repart de 1:1 et le gouverneur la remonte peu à peu.
   */
  endDeparture(): void {
    const was = this.departing;
    this.departing = undefined;
    clipCanvas(this.renderer, undefined); // la sortie se dessine en entier
    this.shownDistance.reset();
    this.state = { ...this.state, distanceM: 0 };
    this.headingReady = true;
    this.cameraReady = true;
    this.grounded = this.groundTarget;
    this.fov = this.camera.fov;
    this.showFigure();
    if (!was) return;
    if (this.camera.near !== was.near) {
      this.camera.near = was.near;
      this.camera.updateProjectionMatrix();
    }
    if (this.governor) this.governor.startAt(1);
    else this.renderer.setPixelRatio(was.ratio);
    this.pacer.invalidate(); // la route se redessine tout de suite
  }

  /** Une compilation suivie jusqu'à sa fin : `dispose()` attend toutes celles déjà parties au GPU. */
  private compileGpu(object: THREE.Object3D, camera: THREE.Camera, scene: THREE.Scene | null, onProgress?: (event: ProgressEvent) => void): Promise<unknown> {
    if (this.disposed) return Promise.resolve();
    return this.gpuTasks.track(() => this.renderer.compileAsync(object, camera, scene, onProgress));
  }

  /** Compile un autre coureur, ou son écusson, avant qu'il paraisse (`compileUnseen` : même caché ou hors du champ). */
  private prepare(object: THREE.Object3D): Promise<unknown> {
    return this.disposed || this.lost ? Promise.resolve() : compileUnseen(this.renderer, object, this.camera, this.scene);
  }

  /** Le monde complet, les programmes de ce qu'on n'a pas encore vu : plus rien à compiler en route (`compileRest`). */
  private async compileTheRest() {
    const alive = () => !this.disposed && !this.lost;
    // D'abord les lots des premières secondes de route (350 m : une trentaine de secondes à 45 km/h) : le premier dessin d'un
    // lot fige l'image 40 ms sur un téléphone, et préparer le reste du monde dure plus de dix secondes. Pixel 9, Col, Noël +
    // hiver, 45 km/h : 15 à 21 images de plus de 100 ms sur 40 s avant, 3 à 6 après.
    await compileNearbyLots(this.compiler, this.scene, this.camera, alive, { reach: FIRST_LOTS_REACH_M, untilIdle: true });
    await compileRest(this.compiler, this.scene, this.camera, alive);
    performance.mark('ride:rest');
    // Les lots du décor proche, vides à cet endroit du monde, que le lancement n'a pas préparés.
    await compileLatentLots(this.compiler, this.scene, this.camera, alive);
    // Puis, tant que la vue vit, les lots d'instances (le décor de Noël) devant le cycliste, un à la fois.
    await compileNearbyLots(this.compiler, this.scene, this.camera, alive);
  }

  /**
   * Montre le cycliste ou le coureur à pied, à la même place sur la route. Le modèle du coureur se charge à la première
   * demande ; le cycliste reste affiché le temps qu'il arrive.
   */
  setFigure(figure: Figure) {
    if (figure === this.figure) return;
    this.figure = figure;
    if (figure === 'run' && !this.runner && !this.runnerLoading) {
      this.runnerLoading = true;
      const character = this.character;
      loadRunnerAvatar(character)
        .then((avatar) => {
          if (this.disposed) return;
          this.runner = new Runner(avatar, this.runKit);
          this.scene.add(this.runner.group);
          this.showFigure();
          // Le personnage a changé pendant le chargement : le coureur prend le bon.
          if (this.character !== character) void this.wearCharacter(this.character);
        })
        .catch((e: unknown) => console.warn('rendu 3D : modèle du coureur indisponible', e))
        .finally(() => (this.runnerLoading = false));
    }
    this.showFigure();
  }

  /**
   * Change le personnage du joueur (vestiaire) : le cycliste et le coureur à pied prennent l'autre modèle sur place, sans
   * refaire la vue. Le modèle se charge s'il manque ; le précédent reste montré d'ici là.
   */
  setCharacter(character: Character): Promise<void> {
    if (character === this.character) return Promise.resolve();
    const previous = this.character;
    this.character = character;
    return this.wearCharacter(character).catch(() => {
      if (this.character === character) this.character = previous; // le prochain choix réessaie
    });
  }

  private async wearCharacter(character: Character): Promise<void> {
    let assets: RiderAssets;
    let runner: THREE.Group | undefined;
    try {
      [assets, runner] = await Promise.all([loadRiderAssets(character), this.runner ? loadRunnerAvatar(character) : undefined]);
    } catch (e) {
      console.warn('rendu 3D : personnage indisponible', e);
      throw e;
    }
    if (this.disposed || this.character !== character) return;
    this.rider.setAvatar(assets.avatar);
    if (runner) this.runner?.setAvatar(runner);
    this.pacer.invalidate();
  }

  private showFigure() {
    const running = this.figure === 'run' && !!this.runner;
    this.rider.group.visible = !running;
    this.world.segmentArches.visible = this.figure !== 'run'; // on ne chronomètre qu'à vélo
    if (this.runner) this.runner.group.visible = running;
    this.place(this.dist, 0);
    this.pacer.invalidate();
  }

  /** Les tenues choisies au vestiaire : celle du cycliste, et celle du coureur à pied (tout de suite s'il est là, à son arrivée sinon). */
  dress(bike: Kit, run: Kit) {
    this.rider.dress(bike);
    this.wearBike(bikeBuildOf(bike));
    this.runKit = run;
    this.runner?.material.paint(run);
    this.pacer.invalidate();
  }

  /** Ce que portent les autres coureurs dessinés (scénarios de bout en bout). */
  othersState() {
    return this.others.state();
  }

  /** La monture de la tenue : elle se charge si elle manque ; la précédente reste montée d'ici là. */
  private wearBike(build: BikeBuild): void {
    if (build === this.bikeBuild) return;
    const previous = this.bikeBuild;
    this.bikeBuild = build;
    loadBike(build)
      .then((bike) => {
        if (this.disposed || this.bikeBuild !== build) return;
        this.rider.setBike(bike);
        this.pacer.invalidate();
      })
      .catch((e: unknown) => {
        if (this.bikeBuild === build) this.bikeBuild = previous; // le prochain habillage réessaie
        console.warn('rendu 3D : vélo indisponible', e);
      });
  }

  setState(s: ViewState) {
    this.state = s;
    this.shownDistance.sync(s.distanceM, performance.now()); // la simulation tourne à 10 Hz (voir `SmoothDistance`)
  }

  /** D'où lire les autres coureurs à dessiner (déjà lissés) : appelée à chaque image. */
  setOthers(source: () => readonly RemoteRiderView[]) {
    this.othersSource = source;
  }

  /** Le numéro du meneur à repérer : appelée à chaque image ; `undefined` : personne. */
  setLeader(source: () => number | undefined) {
    this.leaderSource = source;
  }

  /** La séance de groupe qui roule, pour placer le peloton : appelée à chaque image ; `undefined` : hors groupe. */
  setPack(source: () => PackInfo | undefined) {
    this.packSource = source;
  }

  /** Portes des paliers de séance à venir, vide hors séance. */
  setGates(
    { state, runner, paused }: { state?: WorkoutState; runner?: WorkoutRunner; paused: boolean },
    ride: { snapshot?: { speedKmh: number } },
    run?: { frame: { snapshot: { speedKmh: number } } },
  ) {
    // La vitesse du moment : celle de la sortie, ou celle du coureur pendant une séance de course.
    const speedKmh = runner?.workout.sport === 'run' ? run?.frame.snapshot.speedKmh : ride.snapshot?.speedKmh;
    this.gates.set(state && runner && speedKmh !== undefined ? upcomingGates(state, runner, speedKmh, paused) : []);
  }

  private handleLoss(loss: GpuLoss) {
    if (this.lost || this.disposed) return;
    this.lost = loss;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.onLost?.(loss);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.fill.stop();
    cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();
    this.others.dispose();
    this.leader.dispose();
    // La vue jetée (GPU perdu, autre monde) ne met plus rien à jour : ni nom ni chevron ne doivent rester à l'écran.
    this.onTags?.([]);
    this.onLeader?.(undefined);
    releaseGroundWear();
    removeEventListener('resize', this.onWindowResize);
    this.gpuTasks.close(() => {
      void this.renderer.dispose();
    });
  }

  private size = { w: 0, h: 0 };
  private drawn = false;
  private resolveFirstFrame: () => void = () => {};
  /** Résolue à la première image affichée (pas au rendu fait d'avance, canevas masqué). */
  readonly firstFrame = new Promise<void>((resolve) => (this.resolveFirstFrame = resolve));
  private disposed = false;
  private readonly onWindowResize = () => this.resize();

  /**
   * Taille du canevas. Écran de sortie masqué (vue construite pendant qu'on est sur l'accueil), le canevas mesure 0 :
   * on prend la fenêtre, qu'il occupe en entier une fois affiché. Les shaders sont alors compilés pour le vrai cadrage et
   * les tampons d'image ont déjà leur taille : rien à refaire à l'ouverture. Même taille, rien à faire (`setSize`
   * réalloue les tampons à chaque appel).
   */
  private resize() {
    this.pacer.invalidate(); // changer la taille du canevas l'efface
    const shown = this.canvas.clientWidth > 0 && this.canvas.clientHeight > 0;
    const w = Math.max(1, shown ? this.canvas.clientWidth : window.innerWidth);
    const h = Math.max(1, shown ? this.canvas.clientHeight : window.innerHeight);
    if (w === this.size.w && h === this.size.h) return;
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.onCanvasCleared?.();
  }

  private readonly p = new THREE.Vector3();
  private readonly fwd = new THREE.Vector3();
  private readonly camTarget = new THREE.Vector3();
  private readonly look = new THREE.Vector3();

  /**
   * Pose le cycliste à la distance `d` du trajet, incliné par la pente (celle du relief exagéré, pas celle de la
   * physique : il suit la route telle qu'elle est dessinée). Le cap est lissé pour traverser un carrefour sans à-coup.
   */
  private place(d: number, dtS: number) {
    const pt = this.journey.pointAt(d);
    if (!this.headingReady) {
      this.heading = pt.heading;
      this.headingReady = true;
    } else {
      this.heading += wrapPi(pt.heading - this.heading) * (1 - Math.exp(-dtS * HEADING_RATE));
    }
    const side = sideOf(this.heading);
    const x = pt.x + side.x * this.lane;
    const z = pt.z + side.z * this.lane;
    // Sur la piste d'un vélodrome, le béton relevé porte le coureur plus haut, et il se penche avec le dévers.
    const surf = this.layout.surfaceAt(x, z, this.surf);
    const y = this.layout.roadY(pt.edgeId, pt.y, pt.x, pt.z) + surf.lift;
    const ahead = this.journey.pointAt(d + 2);
    // Dans l'ascenseur, la route 2 m plus loin est 40 m plus haut : le cycliste reste à plat sur la cabine, et déjà en y
    // arrivant (sinon il se cabre presque à la verticale sur les 2 derniers mètres).
    const rise = this.journey.liftAt(d) || this.journey.liftAt(d + 2) ? 0 : this.layout.roadY(ahead.edgeId, ahead.y, ahead.x, ahead.z) + this.layout.surfaceAt(ahead.x + side.x * this.lane, ahead.z + side.z * this.lane, this.surfAhead).lift - y; // montée sur 2 m
    this.p.set(x, y, z);
    const running = this.figure === 'run' && this.runner;
    const group = running ? this.runner!.group : this.rider.group;
    // La chaussée est posée 4 cm au-dessus de la route (`world.ts`) : les pneus comme les semelles reposent dessus.
    const above = ASPHALT_LIFT_M;
    this.bank += (surf.bank - this.bank) * (1 - Math.exp(-dtS * 4));
    const steer = steerOf(this.traffic.selfDrift, this.state.speedKmh / 3.6);
    // Dans un virage il se couche comme un vrai cycliste ; sur la piste, le dévers le penche déjà, et en cabine il ne roule pas.
    const lean = this.cornerLean.step(this.heading, this.journey.liftAt(d) || surf.bank ? 0 : this.state.speedKmh / 3.6, dtS);
    // Il regarde la sortie du virage avant d'y être : ce que la route tourne sur les 10 prochains mètres.
    this.rider.gaze.step(this.journey.liftAt(d) ? 0 : lookYaw(wrapPi(this.journey.pointAt(d + 10).heading - pt.heading)), lean, dtS);
    // À pied, on s'oriente sans se pencher.
    poseOnRoad(group, { x: this.p.x, y: this.p.y + above, z: this.p.z }, this.heading, rise, this.bank, running ? { ...steer, leanRad: 0 } : { ...steer, leanRad: steer.leanRad + lean });
  }

  /** Le couloir habituel sur la route `edgeId` : celui qu'elle impose, sinon à droite de l'axe. */
  private laneOf(edgeId: string): number {
    return this.layout.network.edges.get(edgeId)?.def.laneM ?? LANE_M;
  }

  /** De même pour ma place dans le peloton d'une séance de groupe (`data-zone`). */
  private showZone(zone: string | undefined) {
    if (this.canvas.dataset.zone === zone) return;
    if (zone) this.canvas.dataset.zone = zone;
    else delete this.canvas.dataset.zone;
  }

  /** La place du joueur est aussi écrite sur le canevas (`data-lane`, au décimètre) : les scénarios de bout en bout la lisent. */
  private setLane(lane: number) {
    this.lane = lane;
    const shown = lane.toFixed(1);
    if (this.canvas.dataset.lane !== shown) this.canvas.dataset.lane = shown;
  }

  private readonly surf: Surface = { lift: 0, bank: 0 };
  private readonly surfAhead: Surface = { lift: 0, bank: 0 };
  /** Dévers sous le coureur, lissé : il se penche en entrant dans le virage, pas d'un coup. */
  private bank = 0;

  /** La hauteur de la route à l'image en un point devant le cycliste, ralentisseurs et dévers compris. */
  private roadAheadY(at: ReturnType<Journey['pointAt']>): number {
    return this.layout.roadY(at.edgeId, at.y, at.x, at.z) + this.layout.surfaceAt(at.x, at.z, this.surfAhead).lift;
  }

  /**
   * Caméra de poursuite : 4,4 m derrière, 1,85 m au-dessus (un peu plus en peloton, `chase-pack`), et le regard posé sur la route 14 m devant. Ce regard monte
   * avec la route (`lookHeight`) : en côte la vue se redresse, l'horizon descend à l'écran et la route se dresse devant ;
   * en descente elle plonge. Le champ de vision se resserre en côte et s'élargit en descente et à grande vitesse.
   */
  private follow(dtS: number) {
    // La caméra reste dans l'axe de la route : seul le coureur se balance, sinon l'image paraît ballotter. En cabine,
    // elle tourne autour d'elle au milieu du trajet, le cycliste toujours au centre.
    const lift = this.journey.liftAt(this.dist);
    const cabin = lift ? CABIN_CAMERA[lift.cable ? 'cable' : 'lift'] : undefined;
    const k = lift ? rideSwell(lift.progress) : 0;
    const orbit = cabin && lift ? k * cabin.orbitRad * Math.sin(lift.progress * 2 * Math.PI) : 0;
    const f = forwardOf(this.heading + orbit);
    this.fwd.set(f.x, 0, f.z);
    const chaseBackM = CHASE_BACK_M + PACK_BACK_M * this.packPull;
    // Écrit sur le canevas (au décimètre, hors cabine) : les scénarios de bout en bout le lisent.
    const chase = chaseBackM.toFixed(1);
    if (this.canvas.dataset.chase !== chase) this.canvas.dataset.chase = chase;
    const back = chaseBackM + (cabin?.backM ?? 0) * k;
    // Elle ne suit le coureur qui change de ligne qu'avec retard et à moitié (`chaseLane`).
    this.cameraLane = chaseLane(this.cameraLane, this.lane, this.laneOf(this.journey.pointAt(this.dist).edgeId), dtS);
    const side = sideOf(this.heading);
    const cx = this.p.x + side.x * (this.cameraLane - this.lane);
    const cz = this.p.z + side.z * (this.cameraLane - this.lane);
    const up = CHASE_UP_M + PACK_UP_M * this.packPull + (cabin?.upM ?? 0) * k;
    this.camTarget.set(cx - this.fwd.x * back, this.p.y + up, cz - this.fwd.z * back);
    if (!this.cameraReady) {
      this.camera.position.copy(this.camTarget);
      this.cameraReady = true;
    } else {
      this.camera.position.lerp(this.camTarget, 1 - Math.exp(-dtS * 7));
      // La cabine monte jusqu'à 20 m/s à l'image (le téléphérique file à plus de 100 m/s) : amortie, la caméra resterait
      // sous son plancher, ou loin derrière elle.
      if (lift) this.camera.position.copy(this.camTarget);
    }
    const lookPt = this.journey.pointAt(this.dist + LOOK_AHEAD_M);
    // Dans la cabine, le regard reste à hauteur du cycliste : la route d'après est 600 m plus haut.
    const next = lift ? undefined : this.journey.liftAt(this.dist + LOOK_AHEAD_M);
    let aheadY: number;
    if (cabin) aheadY = this.p.y + cabin.lookM + (cabin.lookMidM - cabin.lookM) * k;
    else if (next) {
      const boardY = this.p.y + CABIN_CAMERA[next.cable ? 'cable' : 'lift'].lookM;
      aheadY = boardingLookY(this.roadAheadY(this.journey.pointAt(next.startM - 0.5)), boardY, next.startM - this.dist, LOOK_AHEAD_M);
    } else aheadY = this.roadAheadY(lookPt);
    this.look.set(
      cx + this.fwd.x * LOOK_AHEAD_M,
      lookHeight(this.p.y, aheadY),
      cz + this.fwd.z * LOOK_AHEAD_M,
    );
    this.camera.lookAt(this.look);

    const target = fovFor(this.journey.gradeAt(this.dist), this.state.speedKmh);
    this.fov += (target - this.fov) * (1 - Math.exp(-dtS * 1.5));
    if (Math.abs(this.camera.fov - this.fov) > 0.02) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
    this.sky.position.copy(this.camera.position);
    this.world.weather(this.camera.position, this.mood);
  }

  /** L'hiver à l'image : la saison est-elle là, et neige-t-il autour de la caméra (scénarios de bout en bout) ? */
  /** Arbres, buissons, herbes et rochers semés autour du cycliste (scénario `monde`). */
  decorState(): { trees: number; bushes: number; tufts: number; rocks: number } {
    return this.world.decorCounts();
  }

  winterState(): { active: boolean; snowing: boolean } {
    return { active: this.drawn_.winter, snowing: this.world.snowing };
  }

  /** Hors de l'écran de sortie, la vue ne dessine plus : inutile de faire chauffer le GPU pour un canevas caché. */
  setActive(on: boolean) {
    this.active = on;
    if (on && !this.raf && !this.lost && !this.disposed) {
      this.lastFrame = 0;
      this.cadence.reset();
      this.pacer.invalidate();
      this.governor?.reset(); // les durées d'avant la pause ne disent rien d'aujourd'hui
      this.raf = requestAnimationFrame((t) => this.frame(t));
    }
  }

  /** Les ombres sont retirées (appareil à la peine). */
  get shadowsOff(): boolean {
    return this.relief?.off ?? false;
  }

  private applyShadows(level: ShadowLevel) {
    this.world.setShadows(level);
    this.others.setShadows(level === 'full');
  }

  private frame(now: number) {
    if (!this.active || this.lost || this.disposed) {
      this.raf = 0;
      return;
    }
    this.raf = requestAnimationFrame((t) => this.frame(t));
    if (this.warming) return; // la préparation masque des objets le temps de ses passes
    if (!this.cadence.due(now)) return; // à 30 images régulières : un rafraîchissement sur deux
    if (this.cadence.halved !== this.halved) {
      this.halved = this.cadence.halved;
      this.onHalved?.();
    }
    const dtMs = this.lastFrame ? now - this.lastFrame : 16.7;
    this.lastFrame = now;
    const dt = Math.min(dtMs / 1000, MAX_DT_S);
    // La résolution ne baisse que si même la cadence régulière ne tient pas : à 60, c'est la cadence qui cède d'abord.
    // Elle remonte aux deux cadences.
    const pixelRatio = this.governor?.frame(dtMs, now, this.cadence.halved);
    if (pixelRatio !== undefined) {
      this.renderer.setPixelRatio(pixelRatio);
      this.pacer.invalidate();
      this.onResolution?.(pixelRatio);
    }
    const shadows = this.cadence.halved && this.governor ? this.relief?.frame(dtMs, this.governor.limited, this.governor.launching) : undefined;
    if (shadows && this.governor) {
      this.applyShadows(shadows);
      this.pacer.invalidate();
      if (shadows === 'reduced') this.onShadowsReduced?.();
      else {
        this.governor.startAt(this.governor.ratio); // les durées d'avec les ombres ne disent plus rien : le processeur est à rejuger
        this.onShadowsOff?.();
      }
    }

    const speedMs = this.state.speedKmh / 3.6;
    // Dans l'ascenseur, la distance avance au pas de la cabine, pas à la vitesse des jambes (voir `Ride`).
    const lift = this.journey.liftAt(this.dist);
    this.shownDistance.step(now, dt, lift ? lift.lengthM / lift.durationS : speedMs);
    const me = { dist: this.dist, speedMs, powerW: this.state.powerW };
    const pack = this.formation.update(dt, this.othersSource(), me, this.packSource(), (d) => this.journey.pointAt(d));
    const riders = pack.riders;
    this.showZone(pack.selfZone);
    this.packPull = chasePull(this.packPull, pack.behind, dt);
    const lanes = this.traffic.update(dt, { point: this.journey.pointAt(this.dist), speedMs, sideM: pack.selfSideM }, riders.filter((r) => !isParked(r)));
    // Le trafic raisonne autour du couloir habituel : sur la piste d'athlétisme, on reste sur la ligne de course.
    this.setLane(lanes.self + this.laneOf(this.journey.pointAt(this.dist).edgeId) - LANE_M);
    this.place(this.dist, dt);
    if (this.figure === 'run' && this.runner) {
      this.runner.animate(dt, this.state.stepCadenceSpm ?? 0, this.state.gait ?? 'stand', speedMs);
    } else {
      this.standing = standingStep(
        this.standing,
        { gradePct: this.journey.gradeAt(this.dist), cadenceRpm: this.state.cadenceRpm, powerW: this.state.powerW, ftpW: this.state.ftpW },
        dt,
      );
      this.grounded = groundedStep(this.grounded, this.groundTarget, dt);
      const sway = pelvisSway(this.state.cadenceRpm, this.standing.powerW, this.state.ftpW);
      this.rider.animate(dt, this.state.cadenceRpm, speedMs, this.standing.on, this.grounded, sway);
      // Écrit sur le canevas (au dixième) : les scénarios de bout en bout le lisent.
      const rocking = this.rider.swayAmount.toFixed(1);
      if (this.canvas.dataset.sway !== rocking) this.canvas.dataset.sway = rocking;
      const upright = this.rider.standAmount.toFixed(1);
      if (this.canvas.dataset.standing !== upright) this.canvas.dataset.standing = upright;
    }
    this.gates.update(dt, this.dist);
    const leaderSlot = this.leaderSource();
    const others = this.others.place(dt, riders, this.p, lanes.others, leaderSlot, (slot) => this.traffic.driftOf(slot));
    if (this.onNearby && now - this.lastNearby >= NEARBY_EVERY_MS) {
      this.lastNearby = now;
      // L'encart montre avec qui rouler : les garés au bord de la route n'y sont pas.
      const around = riders.filter((r) => !isParked(r));
      this.onNearby(
        nearby(
          { x: this.p.x, z: this.p.z, heading: this.heading },
          around.map((r) => ({ slot: r.slot, name: r.name, x: r.point.x, z: r.point.z, jerseyColor: r.jerseyColor, ...(r.sport === 'run' && { followable: false as const }) })),
        ),
      );
    }
    if (this.onTraffic && now - this.lastTraffic >= TRAFFIC_EVERY_MS) {
      this.lastTraffic = now;
      const me = this.journey.pointAt(this.dist);
      const around = riders.map((r) => ({ slot: r.slot, x: r.point.x, z: r.point.z, heading: r.point.heading, laneM: lanes.others.get(r.slot) ?? LANE_M, speedMs: r.riding ? r.speedMs : 0 }));
      this.onTraffic(heardAround({ x: me.x, z: me.z, heading: me.heading, laneM: lanes.self, speedMs }, around));
    }
    if (this.onSurroundings && now - this.lastSurroundings >= SURROUNDINGS_EVERY_MS) {
      this.lastSurroundings = now;
      this.onSurroundings(this.surroundingsAt(this.dist));
    }
    // L'ambiance suit le parcours, qui peut changer sur l'accueil pendant que la vue tourne.
    const mood = this.journey.course?.ambiance ?? 'day';
    if (mood !== this.mood) {
      this.mood = mood;
      this.world.setAmbiance(ambianceFor(mood));
    }
    // Tours de piste bouclés : le tableau et l'écran géant du vélodrome les affichent (rien n'est redessiné s'ils n'ont pas changé).
    this.world.setVelodromeLaps(this.journey.lapsAt(this.dist));
    const cabin = this.journey.liftAt(this.dist);
    this.world.setRide(speedMs, cabin ? { x: this.p.x, y: this.p.y, z: this.p.z, heading: this.heading, line: this.journey.pointAt(cabin.startM + cabin.lengthM / 2).heading, cable: cabin.cable === true, progress: cabin.progress } : undefined);
    // La nuit étoilée du trajet en cabine est aussi écrite sur le canevas : les scénarios de bout en bout la lisent.
    const veil = cabin ? cosmicVeil(cabin.progress).toFixed(1) : '0.0';
    if (this.canvas.dataset.cosmos !== veil) this.canvas.dataset.cosmos = veil;
    this.world.update(dt, this.p);
    this.follow(dt);
    this.camera.updateMatrixWorld(); // les noms se projettent avec la caméra de cette image, pas celle de la précédente
    const lead = this.leader.update(dt, leaderSlot, riders, this.others, this.p, this.camera);
    this.onTags?.(this.others.tags(others, this.camera, this.size.w, this.size.h, lead.tag));
    this.onLeader?.(lead.beacon);
    if (this.pacer.due(now)) renderWithSingleMatrixPass(this.renderer, this.scene, this.camera);
    if (!this.drawn) {
      this.drawn = true;
      performance.mark('ride-first-frame'); // relevé par tools/audit/startup.cjs
      this.resolveFirstFrame();
    }

    this.frameTimes.push(dtMs);
    if (this.frameTimes.length > FRAME_WINDOW) this.frameTimes.shift();
    if (now - this.lastStats >= STATS_EVERY_MS) {
      this.lastStats = now;
      const sorted = [...this.frameTimes].sort((a, b) => a - b);
      const mean = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
      const info = this.renderer.info.render;
      this.onStats?.({
        backend: this.backend,
        fps: 1000 / mean,
        frameP50Ms: percentile(sorted, 0.5),
        frameP95Ms: percentile(sorted, 0.95),
        frameMaxMs: sorted[sorted.length - 1] ?? 0,
        triangles: info.triangles,
        drawCalls: info.drawCalls,
        pixelRatio: this.renderer.getPixelRatio(),
        distanceM: this.dist,
        course: this.journey.course?.id ?? 'inconnu',
        quality: this.drawn_.quality,
        christmas: this.drawn_.christmas,
        shadows: !this.shadowsOff,
        halved: this.cadence.halved,
        ...(this.gpu ? { gpu: this.gpu } : {}),
      });
    }
  }
}

/** Le GPU a été perdu pendant la construction de la vue. */
export class GpuLostError extends Error {
  constructor(readonly loss: GpuLoss) {
    super(`GPU perdu (${loss.api}) : ${loss.message}`);
    this.name = 'GpuLostError';
  }
}
