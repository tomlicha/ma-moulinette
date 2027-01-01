import * as THREE from 'three/webgpu';
import type { GarageFrame } from '../../domain/garage/director';
import type { WardrobeSport } from '../../domain/progress/wardrobe/pieces';
import { centerOf, cornersOf, OBJECTS, SPOTS, VISITOR_PLACES, WALL_POSTERS, wallPlaces, type Box, type GarageItem, type GarageObject, SCREEN_FACE } from '../../domain/garage/layout';
import { bikeBuildOf, type BikeBuild } from '../../domain/progress/wardrobe/bike-model';
import { loadGarageAssets, loadGarageAvatar, loadGarageBike, loadGarageFriendAvatar, loadGarageRunnerAvatar } from '../core/assets';
import { showBikeOptions } from '../core/bike-options';
import type { Figure as Character } from '../../shared/figure';
import type { ScreenRect } from '../core/canvas-clip';
import { compileOverlapped } from '../core/pipeline-compiler';
import { compileRest, compileUnseen } from '../core/precompile';
import { overFrames } from '../core/over-frames';
import { placeFaces, type Showcase } from '../../domain/garage/showcase';
import type { Kit } from '../core/region-material';
import { paintsOf } from '../../domain/progress/wardrobe/wardrobe';
import { releasable } from '../core/release';
import { capPixelRatio } from '../core/pixel-cap';
import { createRenderer } from '../core/renderer';
import { BIKE_NODE } from '../core/asset-contract';
import { RegionMaterial } from '../core/region-material';
import type { ChaseStart } from '../core/ride-feel';
import { mountLean } from '../riders/garage-pose';
import { readBikeFit } from '../riders/rider';
import { v3 } from '../riders/rider-pose';
import { DetachedBike } from './garage-bike';
import { blendFrames, chaseFrame, frameFor, garageCamera, WALL_BAND, type Band, type CameraFrame, type GarageFocus } from './garage-camera';
import { drawWallPoster, WALL_POSTER_SIZE, type WallPoster } from './ride-poster';
import { doorOpening, doorWarp } from './garage-opening';
import { DOOR_RATE, Doorway, type PortalState } from './garage-doorway';
import { GarageOutside, type OutsideFriend } from './garage-outside';
import { GarageRider, type GarageBike } from './garage-rider';
import { GarageShoes } from './garage-shoes';
import { runnerSteps } from '../riders/runner';
import { buildGarageRoom, SKY, WARDROBE_REST, type GarageRoom } from './garage-room';
import { boardCanvasSize, drawBoard, drawPoster, drawRecordsPlaque, RECORDS_PLAQUE, drawScreen, makeCanvas, type BoardPage, type MiniScreen, type PosterContent } from './garage-textures';

export type { ScreenRect };

/** Ce qu'un emplacement du mur porte : son contenu, et s'il est peint. */
interface Hanging {
  key: string | undefined;
  propose: boolean;
  painted: boolean;
}

export type GarageTarget = GarageObject | 'rider';

export type { PortalState } from './garage-doorway';

/** Ouverture des portes de la penderie, en radians. */
const DOOR_SWING = 1.85;
/** Le glissement de la caméra vers le vestiaire ou le vélo, et retour, en s. */
const FOCUS_S = 1;

/**
 * Le garage de l'accueil en 3D (docs/design/accueil-garage.md) : la pièce, le vélo sur son support, le personnage, et ce
 * que peignent le tableau, l'affiche et l'écran. Elle ne décide rien : on lui dit ce qui est installé et ce qui est écrit,
 * et elle joue l'image du metteur en scène (`show`). Elle dit où sont ses objets à l'écran (`rects`), pour qu'on y pose
 * des boutons. Elle ne dessine que quand on le lui demande.
 */
export class GarageView {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(36, 16 / 10, 0.1, 60);
  private readonly boardCanvas = makeCanvas(boardCanvasSize().w, boardCanvasSize().h);
  private readonly blankCanvas = makeCanvas(boardCanvasSize().w, boardCanvasSize().h);
  private readonly posterCanvas = makeCanvas(700, 980);
  private readonly screenCanvas = makeCanvas(528, 320);
  /** Les affiches du mur de droite : leur canevas, ce qui y est peint, et la place qui leur est laissée à l'écran. */
  private readonly wallCanvases = WALL_POSTERS.map(() => makeCanvas(WALL_POSTER_SIZE.w, WALL_POSTER_SIZE.h));
  private readonly wall: (Hanging | undefined)[] = [];
  private wallAlone = false;
  /** Tourné vers le mur des sorties : 0 au garage, 1 face à lui. */
  private facing = 0;
  private band: Band = WALL_BAND;
  private readonly recordsCanvas = makeCanvas(RECORDS_PLAQUE.w, RECORDS_PLAQUE.h);
  private readonly room: GarageRoom;
  /** Le cycliste, et le coureur à pied (chargé à la première course) : un seul se montre, selon le sport. */
  private readonly rider: GarageRider;
  private runnerRider: GarageRider | undefined;
  private runnerLoad: Promise<void> | undefined;
  private runnerSource: THREE.Group | undefined;
  /** Le personnage (homme, femme) des deux modèles ; celui dont le coureur a été chargé, pour le refaire s'il a changé. */
  private character: Character = 'm';
  private runnerCharacter: Character = 'm';
  private sport: WardrobeSport = 'bike';
  private worn = { footpod: false };
  private runKit: Kit | undefined;
  /** Les appuis du vélo monté, que le personnage lit. */
  private bikeFit!: GarageBike;
  private bike!: THREE.Object3D;
  private readonly shoes: GarageShoes;
  /** Le vélo en route (poussé, monté) : prêt et caché dès la construction. */
  private rideBike!: DetachedBike;
  /** Les modèles de vélo chargés (celui de route dès le départ), celui de la tenue, et son chargement. */
  private readonly bikes: Map<BikeBuild, THREE.Group>;
  private wantedBike: BikeBuild = 'road';
  private bikeLoad: Promise<void> = Promise.resolve();
  private readonly boards = new Map<string, BoardPage>();
  /** La séance peinte sur la texture du tableau. */
  private drawn = '\0';
  private lastFrame: GarageFrame | undefined;
  /** Le nombre de places de la vitrine. */
  private places = 0;
  /** Le départ vers la route est en cours : le dehors surexposé. */
  private departing = false;
  /** Part de lumière du dehors (0 : le jour, 1 : le blanc chaud du départ). */
  private glow = 0;
  private readonly outside: GarageOutside;
  private friendRunner?: Promise<void>;
  /** Les montures des amis autres que la route : en cours de chargement ou là, et leurs modèles à détruire. */
  private readonly friendBikes = new Map<BikeBuild, Promise<void>>();
  private readonly friendBikeSources: THREE.Group[] = [];
  private friendRunnerSource?: THREE.Group;
  /** Un dessin d'ami est prêt à paraître : la scène est à redessiner. */
  onChange?: () => void;
  /** Le rideau de la porte, levé au repos. */
  private readonly doorway = new Doorway();
  private posterPop = 1;
  private disposed = false;
  private size = { w: 1, h: 1 };
  private readonly v = new THREE.Vector3();
  /** Le ciel, vu par la verrière et au-delà des murs. */
  private readonly sky = new THREE.Color(SKY);
  private portal: PortalState = 'off';
  /** L'avatar de la route a pris le relais au seuil : le personnage et son vélo ne se dessinent plus ici. */
  private riderHidden = false;
  private lastCamera: CameraFrame = garageCamera(16 / 10);

  private constructor(
    private readonly renderer: THREE.WebGPURenderer,
    private avatar: THREE.Group,
    private readonly bikeModel: THREE.Group,
    shoesModel: THREE.Group,
  ) {
    this.scene.background = this.sky;
    drawBoard(this.blankCanvas, null, 0);
    drawRecordsPlaque(this.recordsCanvas);
    this.room = buildGarageRoom({ board: this.boardCanvas, blankBoard: this.blankCanvas, poster: this.posterCanvas, screen: this.screenCanvas, records: this.recordsCanvas, wall: this.wallCanvases });
    this.scene.add(this.room.root);

    // Lumière : le jour de la rue (de face, en hauteur), la lampe chaude au-dessus de l’affiche, un fond doux.
    this.scene.add(new THREE.HemisphereLight(0xfff4e0, 0x8a7a5c, 1.5));
    const sun = new THREE.DirectionalLight(0xffe7c4, 2.1);
    sun.position.set(-2.5, 5.5, 5);
    sun.target.position.set(0, 0, -1);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -2, near: 1, far: 15 });
    sun.shadow.bias = -0.0005;
    this.scene.add(sun, sun.target);
    const lamp = new THREE.PointLight(0xffd59a, 2.2, 4.5, 1.6);
    lamp.position.set(-2.08, 2.3, -1.4);
    this.scene.add(lamp);

    this.shoes = new GarageShoes(shoesModel);
    this.scene.add(this.shoes.mesh);

    // Le vélo au repos sur son support, entier, roue avant vers +x, et le même en route.
    this.bikeMaterial = new RegionMaterial();
    this.bikes = new Map([['road', bikeModel]]);
    this.mountBike(bikeModel);

    this.outside = new GarageOutside(undefined, undefined, (o) => this.prepareFriend(o));
    this.outside.group.visible = true;
    this.scene.add(this.outside.group);
    this.room.setDoor(this.doorway.lift);

    this.rider = new GarageRider(avatar, this.bikeFit);
    this.scene.add(this.rider.group);

    this.room.revealBoard(0);
    // L'affiche attend son dessin (la police se charge) : papier crème en attendant, jamais un carré noir.
    const pg = this.posterCanvas.getContext('2d')!;
    pg.fillStyle = '#fff6e2';
    pg.fillRect(0, 0, this.posterCanvas.width, this.posterCanvas.height);
    drawScreen(this.screenCanvas, { from: [], to: [] });
    this.setItems({ trainer: false, hr: false, footpod: false, treadmill: false });
  }

  private readonly bikeMaterial: RegionMaterial;

  /** Met le vélo `model` au garage à la place du précédent : sur le trainer, en route, et les appuis que le personnage lit. */
  private mountBike(model: THREE.Group): void {
    if (this.bike) this.scene.remove(this.bike, this.rideBike.group);
    const bike = model.clone(true);
    bike.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.material = this.bikeMaterial;
      mesh.castShadow = true;
    });
    const rear = bike.getObjectByName(BIKE_NODE.rearWheel);
    const axle = rear ? rear.position.clone() : new THREE.Vector3(0, 0.34, -0.41);
    if (rear) rear.visible = true;
    const onTrainer = { x: this.room.bikeAt.x - axle.z, z: this.room.bikeAt.z, yaw: Math.PI / 2 };
    bike.rotation.y = onTrainer.yaw;
    bike.position.set(onTrainer.x, 0, onTrainer.z);
    this.bike = bike;
    this.rideBike = new DetachedBike(model, this.bikeMaterial, onTrainer);
    this.scene.add(bike, this.rideBike.group);

    // Où est le pied du vélo, vu du personnage à la place où il le décroche (`left` : sa gauche, `ahead` : devant lui).
    const bikeSpot = SPOTS.grab;
    const dx = onTrainer.x - bikeSpot.x;
    const dz = onTrainer.z - bikeSpot.z;
    const ahead = dx * Math.sin(bikeSpot.yaw) + dz * Math.cos(bikeSpot.yaw);
    const left = dx * Math.cos(bikeSpot.yaw) - dz * Math.sin(bikeSpot.yaw);
    this.bikeFit = { fit: readBikeFit(model), onTrainer: v3(left, 0, ahead) };
  }

  /**
   * Le vélo de la tenue et ses options : le modèle se charge s'il manque, le précédent reste montré d'ici là. Résout quand
   * il est en place (à redessiner).
   */
  private wearBike(kit: Kit): Promise<void> {
    const model = bikeBuildOf(kit);
    this.showOptions();
    if (model === this.wantedBike) return this.bikeLoad;
    const previous = this.wantedBike;
    this.wantedBike = model;
    const mount = (source: THREE.Group) => {
      if (this.disposed || this.wantedBike !== model) return;
      this.mountBike(source);
      this.showOptions();
      this.rider.setBike(this.bikeFit);
      this.runnerRider?.setBike(this.bikeFit);
    };
    const known = this.bikes.get(model);
    if (known) {
      mount(known);
      return (this.bikeLoad = Promise.resolve());
    }
    return (this.bikeLoad = loadGarageBike(model)
      .then((source) => {
        if (this.disposed) return disposeTree(source);
        this.bikes.set(model, source);
        mount(source);
      })
      .catch((e: unknown) => {
        if (this.wantedBike === model) this.wantedBike = previous; // le prochain habillage réessaie
        console.warn('garage : vélo indisponible', e);
      }));
  }

  /** La roue pleine et les bidons de la tenue montrée, sur les deux vélos du garage. */
  private showOptions(): void {
    const kit = (this.trial ?? this.kits)?.bike ?? {};
    showBikeOptions(this.bike, kit);
    showBikeOptions(this.rideBike.group, kit);
  }

  /** Crée la vue sur `canvas` : moteur de rendu, modèles (personnage `character`, vélo). */
  static async create(canvas: HTMLCanvasElement, character: Character = 'm'): Promise<GarageView> {
    const [{ renderer }, { avatar, bike, shoes }] = await Promise.all([createRenderer(canvas, false, { alpha: true }), loadGarageAssets(character)]);
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    capPixelRatio(renderer);
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, coarse ? 1.5 : 2));
    const release = releasable(renderer);
    const view = new GarageView(renderer, avatar, bike, shoes);
    view.character = view.runnerCharacter = character;
    view.baseRatio = renderer.getPixelRatio();
    view.release = release;
    view.slow = softwareRendering(renderer);
    if (view.slow) view.economize();
    return view;
  }

  private release: () => void = () => {};
  private friendAvatar: THREE.Group | undefined;

  /** Rendu logiciel (pas de vrai GPU) : la scène ne s'anime pas. */
  slow = false;
  /** Définition hors départ par la porte. */
  private baseRatio = 1;

  /** L'appareil peine : définition 1:1 et plus d'ombres portées. */
  economize(): void {
    this.baseRatio = 1;
    this.renderer.setPixelRatio(1);
    this.renderer.shadowMap.enabled = false;
    this.resize(this.size.w, this.size.h);
  }

  /** La porte pendant un départ (`PortalState`). */
  setPortal(s: PortalState): void {
    this.portal = s;
    this.doorway.setPortal(s);
  }

  /** La porte baissée d'un coup : le monde n'est pas encore montré. */
  shutDoor(): void {
    this.portal = 'closed';
    this.doorway.shut();
    this.showDoor();
  }

  get doorDown(): boolean {
    return this.doorway.down;
  }

  /** Ce qui s'entend de la dernière image : la porte (part levée), ce qui est derrière (le vrai monde ou le décor peint), un pas posé. */
  get heard(): { lift: number; world: boolean; footfall: number } {
    return { lift: this.doorway.lift, world: this.doorway.see, footfall: this.riderHidden ? 0 : this.active.footfall };
  }

  /** Le rideau et ce qu'il découvre : la route (canevas transparent) ou le décor peint ; les amis dans les deux cas. */
  private showDoor(): void {
    const see = this.doorway.see;
    this.scene.background = see ? null : this.sky;
    this.room.skyShield.visible = see;
    this.renderer.setClearAlpha(see ? 0 : 1);
    // Au départ par la porte, les deux scènes se dessinent à chaque image : 1:1 (mesure du 8/12, docs/performance.md).
    const ratio = see && this.departing ? 1 : this.baseRatio;
    if (this.renderer.getPixelRatio() !== ratio) {
      this.renderer.setPixelRatio(ratio);
      this.resize(this.size.w, this.size.h);
    }
    this.room.setDoor(this.doorway.lift);
    this.outside.group.visible = this.doorway.lift > 0;
    this.outside.setDecor(this.doorway.decor);
  }

  setRiderHidden(on: boolean): void {
    this.riderHidden = on;
    // Le vélo détaché, lui, reprend sa visibilité à chaque image (`DetachedBike.show`).
    if (!on) this.showFigure();
  }

  /** Le cadrage de la dernière image : la route le reprend, ramené dans le monde. */
  cameraFrame(): CameraFrame {
    return this.lastCamera;
  }

  /**
   * La partie de la fenêtre où la route dessous se voit, tant que la caméra est à sa place (`garage-opening.ts`) ;
   * `undefined` pendant le départ.
   */
  doorOpening(): ScreenRect | undefined {
    const r = doorOpening(this.lastCamera, this.size.w, this.size.h);
    if (!r) return undefined;
    const at = this.renderer.domElement.getBoundingClientRect();
    return { ...r, x: r.x + at.left, y: r.y + at.top };
  }

  /** La déformation qui garde sur la porte une route dessinée pour le cadrage `from` (`garage-opening.ts`). */
  doorWarp(from: CameraFrame): string | undefined {
    return doorWarp(from, this.lastCamera, this.size.w, this.size.h);
  }

  /** L'éblouissement du dehors générique, seulement sans porte sur le monde. */
  private glowTarget(): number {
    return this.portal === 'off' && this.departing ? 1 : 0;
  }

  /** Ce qui est connecté (les pastilles du vélo et des chaussures) et ce que le personnage porte. */
  setItems(items: Record<GarageItem, boolean>): void {
    this.room.setConnected({ bike: items.trainer, shoes: items.treadmill });
    this.worn = { footpod: items.footpod };
    this.rider.setWorn(this.worn);
    this.runnerRider?.setWorn(this.worn);
  }

  /** La vitrine des défis : une place par défi ; sa lumière suit ce qu'elle contient. */
  setShowcase(s: Showcase): void {
    this.room.setShowcase(s);
    this.places = s.total;
  }

  /** Éclaire une place de la vitrine (aucune sans index). */
  highlight(index: number | undefined): void {
    this.room.highlight(index);
  }

  /** Où sont les places de la vitrine à l'écran (pour leurs boutons). */
  placeRects(): (ScreenRect | null)[] {
    return placeFaces(this.places).map((b) => this.project(b));
  }

  /** Ce que désigne une clé du tableau (`null` : sortie libre). */
  setBoardContent(key: string, page: BoardPage): void {
    this.boards.set(key, page);
    if (this.drawn === key) this.drawn = '\0'; // à repeindre
  }

  async setPoster(content: PosterContent): Promise<void> {
    await drawPoster(this.posterCanvas, content);
    this.room.poster.texture.needsUpdate = true;
    this.posterPop = 0;
  }

  /** Les affiches du mur de droite, une par emplacement (`undefined` : vide). Ne repeint que ce qui change. */
  async setWall(posters: readonly (WallPoster | undefined)[]): Promise<void> {
    // Une liste d'une seule place : aucune sortie (ui/calendar/wall-model.ts), « Proposer » est au milieu.
    this.wallAlone = posters.length === 1;
    this.slideWall();
    await Promise.all(
      this.room.wall.map(async (slot, i) => {
        const p = posters[i];
        const key = p && JSON.stringify(p);
        if (key === this.wall[i]?.key) return;
        const hung: Hanging = { key, propose: p?.kind === 'propose', painted: false };
        this.wall[i] = hung;
        this.showWall();
        if (!p) return;
        await drawWallPoster(this.wallCanvases[i]!, p);
        if (this.disposed || this.wall[i] !== hung) return;
        hung.painted = true;
        slot.texture.needsUpdate = true;
        this.showWall();
      }),
    );
  }

  /** La part de la hauteur laissée aux affiches, entre le titre et la barre du mur. */
  setWallBand(band: Band): void {
    this.band = band;
    if (this.focus.to === 'wall') this.placeCamera(this.lastFrame);
  }

  /** Où sont les quatre emplacements du mur à l'écran. */
  wallRects(): (ScreenRect | null)[] {
    return wallPlaces(this.wallAlone, this.facing).map((b) => this.project(b));
  }

  /**
   * « Proposer une sortie » ne se montre au repos que seule : sans sortie, rien d'autre n'invite au mur. Face au mur, le bureau
   * et le montant de la porte s'effacent.
   */
  private showWall(): void {
    const facing = this.focus.to === 'wall';
    this.room.wall.forEach((slot, i) => {
      const hung = this.wall[i];
      slot.group.visible = !!hung?.painted && (facing || this.wallAlone || !hung.propose);
    });
    this.room.desk.visible = this.room.jamb.visible = !facing;
  }

  setScreen(screen: MiniScreen): void {
    drawScreen(this.screenCanvas, screen);
    this.room.screen.texture.needsUpdate = true;
  }

  setNews(on: boolean): void {
    this.room.newsDot.visible = on;
  }

  /**
   * Les amis qu'on voit dehors. Se tient quand ce qui se charge à part est là (modèle à pied, combinaisons), à redessiner.
   * Le modèle à pied ne se charge qu'au premier ami à pied, et ses matières se compilent avant qu'il paraisse.
   */
  setFriends(friends: readonly OutsideFriend[]): Promise<unknown> {
    this.outside.setFriends(friends);
    const prints = this.outside.prints;
    const builds = new Set(friends.filter((f) => f.sport !== 'run').map((f) => bikeBuildOf(paintsOf(f.outfit ?? {}))));
    builds.delete('road');
    const bikes = Promise.all([...builds].map((build) => this.loadFriendBike(build)));
    if (!friends.some((f) => f.sport === 'run')) return Promise.all([prints, bikes]);
    this.friendRunner ??= loadGarageRunnerAvatar()
      .then(async (avatar) => {
        if (this.disposed) return disposeTree(avatar);
        this.friendRunnerSource = avatar;
        // L'écusson et les poses du modèle, une étape par image : d'un bloc, le premier coureur figeait la page.
        await overFrames(runnerSteps(avatar));
        if (!this.disposed) await this.outside.setRunners(avatar);
      })
      .catch((e: unknown) => {
        this.friendRunner = undefined; // le prochain ami à pied réessaie
        console.warn('garage : modèle du coureur des amis indisponible', e);
      });
    return Promise.all([prints, bikes, this.friendRunner]);
  }

  /** Une monture des amis : une copie à eux, chargée au premier qui l'a choisie, détruite avec le garage. */
  private loadFriendBike(build: BikeBuild): Promise<void> {
    let loading = this.friendBikes.get(build);
    if (!loading) {
      loading = loadGarageBike(build)
        .then((bike) => {
          if (this.disposed) return disposeTree(bike);
          this.friendBikeSources.push(bike);
          return this.outside.setKitBike(build, bike);
        })
        .catch((e: unknown) => {
          this.friendBikes.delete(build); // le prochain habillage réessaie
          console.warn('garage : vélo des amis indisponible', e);
        });
      this.friendBikes.set(build, loading);
    }
    return loading;
  }

  /** Compile un coureur d'ami ou son dessin avant qu'il paraisse. En rendu logiciel, rien n'est compilé d'avance (`warm`). */
  private async prepareFriend(object: THREE.Object3D): Promise<void> {
    try {
      if (!this.slow && !this.disposed) await compileUnseen(this.renderer, object, this.camera, this.scene);
    } finally {
      this.onChange?.();
    }
  }

  /** Les amis montrés dehors (scénarios de bout en bout). */
  friendsState() {
    return this.outside.state();
  }

  /** La tenue du vélo habille le cycliste et son vélo ; celle de la course, le coureur à pied et les chaussures du paillasson. */
  /** Les maillots pendus dans la penderie : une couleur par cintre. */
  setRack(colors: readonly number[]): void {
    this.room.setRack(colors);
  }

  /** Habille le personnage et son vélo. Résout quand le vélo de la tenue est en place (à redessiner). */
  dress(bike: Kit, run: Kit): Promise<void> {
    this.kits = { bike, run };
    if (this.trial) return Promise.resolve(); // l'essai reste montré ; la tenue revient à sa fin
    return this.paintKits(bike, run);
  }

  /** La tenue gardée, que l'essai recouvre. */
  private kits: { bike: Kit; run: Kit } | undefined;
  private trial: { bike: Kit; run: Kit } | undefined;

  /** Au vestiaire, une pièce essayée : peinte par-dessus la tenue ; `undefined` remet la tenue gardée. */
  dressTrial(kits: { bike: Kit; run: Kit } | undefined): Promise<void> {
    this.trial = kits;
    const k = kits ?? this.kits;
    return k ? this.paintKits(k.bike, k.run) : Promise.resolve();
  }

  private paintKits(bike: Kit, run: Kit): Promise<void> {
    this.rider.dress(bike);
    this.bikeMaterial.paint(bike);
    this.runKit = run;
    this.runnerRider?.dress(run);
    this.shoes.paint(run);
    return this.wearBike(bike);
  }

  /**
   * Le personnage du garage : le cycliste, ou le coureur à pied en mode course (casquette, chaussures de course). Le modèle
   * du coureur se charge à la première demande ; le cycliste reste montré le temps qu'il arrive. Résout quand le personnage
   * voulu est en place (à redessiner : le garage ne dessine que sur demande).
   */
  setSport(sport: WardrobeSport): Promise<void> {
    this.sport = sport;
    if (sport === 'run' && !this.runnerRider && !this.runnerLoad) {
      const character = this.character;
      this.runnerLoad = loadGarageRunnerAvatar(character)
        .then(async (avatar) => {
          if (this.disposed) return disposeTree(avatar);
          this.runnerSource = avatar;
          this.runnerCharacter = character;
          const runner = new GarageRider(avatar, this.bikeFit, this.runKit);
          runner.setWorn(this.worn);
          this.scene.add(runner.group);
          this.runnerRider = runner;
          this.showFigure();
          // Le personnage a changé pendant le chargement : le coureur suit.
          if (this.character !== character) await this.wearRunner(this.character);
        })
        .catch((e: unknown) => {
          this.runnerLoad = undefined; // la prochaine course réessaie
          console.warn('garage : modèle du coureur indisponible', e);
        });
    }
    this.showFigure();
    return this.runnerLoad ?? Promise.resolve();
  }

  /**
   * Change le personnage (vestiaire) : le cycliste debout et, s'il est là, le coureur à pied prennent l'autre modèle sur
   * place. Le précédent reste montré le temps du chargement. Résout quand c'est fait (à redessiner).
   */
  async setCharacter(character: Character): Promise<void> {
    if (character === this.character) return;
    const previous = this.character;
    this.character = character;
    try {
      const avatar = await loadGarageAvatar(character);
      if (this.disposed || this.character !== character) return disposeTree(avatar);
      this.rider.setAvatar(avatar);
      disposeTree(this.avatar);
      this.avatar = avatar;
    } catch (e) {
      console.warn('garage : personnage indisponible', e);
      if (this.character === character) this.character = previous; // le prochain choix réessaie
      return;
    }
    if (this.runnerRider) await this.wearRunner(character);
  }

  private async wearRunner(character: Character): Promise<void> {
    if (!this.runnerRider || this.runnerCharacter === character) return;
    try {
      const avatar = await loadGarageRunnerAvatar(character);
      if (this.disposed || this.character !== character || !this.runnerRider) return disposeTree(avatar);
      this.runnerRider.setAvatar(avatar);
      if (this.runnerSource) disposeTree(this.runnerSource);
      this.runnerSource = avatar;
      this.runnerCharacter = character;
    } catch (e) {
      console.warn('garage : coureur indisponible', e);
    }
  }

  /** Celui des deux personnages qu'on voit et qu'on anime. */
  private get active(): GarageRider {
    return this.sport === 'run' && this.runnerRider ? this.runnerRider : this.rider;
  }

  private showFigure(): void {
    const active = this.active;
    this.rider.group.visible = active === this.rider;
    if (this.runnerRider) this.runnerRider.group.visible = active === this.runnerRider;
  }

  /** Taille du canevas en pixels CSS. */
  resize(w: number, h: number): void {
    this.size = { w: Math.max(1, w), h: Math.max(1, h) };
    this.renderer.setSize(this.size.w, this.size.h, false);
    this.placeCamera(this.lastFrame);
  }

  /** La pose de départ de la caméra de la route : en partant, le plan du garage finit exactement dessus. */
  setChase(pose: ChaseStart | undefined): void {
    this.chase = pose;
  }

  private chase: ChaseStart | undefined;

  /** Où regarde la caméra (le garage, le personnage au vestiaire, le vélo) et le glissement en cours vers ce cadrage. */
  private focus: { to: GarageFocus; freeShare: number; from: CameraFrame | undefined; t: number; fromWall?: boolean } = { to: 'room', freeShare: 1, from: undefined, t: 1 };
  /** Le personnage tourné à la main au vestiaire, en radians. */
  private spin = 0;

  /**
   * Le cadrage : tout le garage, ou au vestiaire le personnage (`rider`) ou le vélo, dans la part gauche `freeShare` de
   * l'écran laissée libre par le panneau. La caméra y glisse en `FOCUS_S`, ou y coupe (`instant`).
   */
  setFocus(focus: GarageFocus, freeShare: number, instant: boolean): void {
    if (focus === this.focus.to && freeShare === this.focus.freeShare) return;
    const facedWall = this.focus.to === 'wall';
    this.focus = { to: focus, freeShare, from: instant ? undefined : this.lastCamera, t: instant ? 1 : 0, fromWall: facedWall && !instant };
    this.showWall();
    if (facedWall) this.showFigure(); // face au mur, on ne le voyait pas
    this.placeCamera(this.lastFrame);
  }

  /**
   * La caméra est cadrée de près (le vestiaire, le vélo, la vitrine) ou en chemin d'un cadrage à l'autre : la porte n'est
   * pas à l'écran, ou le mouvement a besoin de toute la puce. Ce qui se dessine derrière elle peut attendre.
   */
  get zoomed(): boolean {
    return this.focus.to !== 'room' || this.focus.t < 1;
  }

  /** La caméra est arrivée au cadrage demandé. */
  get arrived(): boolean {
    return this.focus.t >= 1;
  }

  /** Où est la dalle de l'ordinateur à l'écran (pixels CSS du canevas). */
  screenRect(): ScreenRect | null {
    return this.project(SCREEN_FACE);
  }

  /** Au vestiaire, le personnage tourné sur lui-même de `degrees` (0 : face à la caméra). */
  setSpin(degrees: number): void {
    this.spin = (degrees * Math.PI) / 180;
  }

  /** Le cadrage du garage ; en partant (`chase` de l'image), mêlé à la poursuite de la route. */
  /** Seule au mur, « Proposer » suit le regard : du coin vers le milieu. */
  private slideWall(): void {
    this.room.wall[0]!.group.position.set(...centerOf(wallPlaces(this.wallAlone, this.facing)[0]!));
  }

  private placeCamera(f: GarageFrame | undefined): void {
    // Où en est le regard vers le mur, pendant le glissé aussi.
    const t = this.focus.from ? this.focus.t * this.focus.t * (3 - 2 * this.focus.t) : 1;
    this.facing = this.focus.to === 'wall' ? t : this.focus.fromWall ? 1 - t : 0;
    this.slideWall();
    const aspect = this.size.w / this.size.h;
    // Sa fiche le cadre là où il est ; le vestiaire cadre la place devant la penderie, où il se rend.
    const at = this.focus.to === 'sheet' && f ? f : SPOTS.dressing;
    let c: CameraFrame = frameFor(this.focus.to, aspect, at, this.focus.freeShare, this.band);
    if (this.focus.from && this.focus.t < 1) {
      const k = this.focus.t * this.focus.t * (3 - 2 * this.focus.t);
      c = blendFrames(this.focus.from, c, k);
    }
    if (f && f.chase > 0 && this.chase) c = blendFrames(c, chaseFrame(f, this.chase), f.chase);
    this.camera.fov = c.fov;
    this.camera.aspect = aspect;
    this.camera.position.set(c.position.x, c.position.y, c.position.z);
    this.camera.lookAt(c.target.x, c.target.y, c.target.z);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.lastCamera = c;
    this.room.lookFrom(c.position);
  }

  /** Joue l'image `f` du metteur en scène, `dtS` après la précédente, et dessine. */
  show(f: GarageFrame, dtS: number): void {
    this.lastFrame = f;
    this.active.animate(dtS, f);
    if (f.act === 'model' || f.act === 'fit') this.active.group.rotation.y += this.spin;
    const gliding = this.focus.t < 1;
    if (gliding) this.focus.t = Math.min(1, this.focus.t + dtS / FOCUS_S);
    // Les portes de la penderie : au repos ouvertes sur les maillots ; il les ouvre en grand en y allant.
    const [left, right] = this.room.wardrobeDoors;
    left.rotation.y = -Math.max(WARDROBE_REST[0], f.doorOpen * DOOR_SWING);
    right.rotation.y = Math.max(WARDROBE_REST[1], f.doorOpen * DOOR_SWING);
    // Le vélo : sur son support, ou en route (à la main, monté).
    this.bike.visible = f.bike.on === 'trainer';
    this.rideBike.show(f.bike, dtS, f.speed, this.active.crankAngle, mountLean(f.mount));
    this.room.setBikeOnStand(this.bike.visible);
    // Le rideau ne descend qu'au départ, quand le monde se prépare ; le dehors s'éblouit sans toucher aux amis.
    this.departing = f.exitDoor;
    this.doorway.step(dtS);
    const glow = this.glowTarget();
    this.glow += Math.sign(glow - this.glow) * Math.min(Math.abs(glow - this.glow), dtS * DOOR_RATE);
    this.outside.setGlow(this.glow);
    this.outside.step(this.departing, dtS);
    this.showDoor();
    const hidden = this.riderHidden || this.focus.to === 'wall';
    if (hidden) this.rider.group.visible = this.rideBike.group.visible = false;
    if (hidden && this.runnerRider) this.runnerRider.group.visible = false;
    this.posterPop = Math.min(1, this.posterPop + dtS * 3);
    const k = 1 - 0.08 * Math.sin(Math.PI * this.posterPop);
    this.room.poster.mesh.scale.set(k, k, 1);
    this.room.poster.mesh.rotation.z = 0.06 * Math.sin(Math.PI * this.posterPop) * (1 - this.posterPop);
    if (f.board.key !== this.drawn) {
      drawBoard(this.boardCanvas, this.boards.get(f.board.key) ?? null, 1);
      this.room.board.texture.needsUpdate = true;
      this.drawn = f.board.key;
    }
    this.room.revealBoard(f.board.reveal);
    if (f.chase > 0 || gliding || (this.focus.to === 'sheet' && f.speed > 0)) this.placeCamera(f);
    this.renderer.render(this.scene, this.camera);
  }

  /** Il reste un mouvement à finir sans que le metteur en scène bouge (fondu d'un geste, porte, affiche). */
  get settling(): boolean {
    const door = this.doorway.moving;
    const dazzle = Math.abs(this.glow - this.glowTarget()) > 1e-3;
    return this.focus.t < 1 || this.active.settling || this.rideBike.easing || this.posterPop < 1 || door || dazzle || this.outside.moving;
  }

  /** Au repos, dans combien de ms quelque chose bougera de soi-même (un coup d'œil du personnage). */
  get idleWakeMs(): number | undefined {
    return this.active.idleWakeMs;
  }

  /** Où sont les objets à l'écran (pixels CSS) ; le personnage d'après sa dernière place. */
  rects(): Record<GarageTarget, ScreenRect | null> {
    const out = {} as Record<GarageTarget, ScreenRect | null>;
    for (const key of Object.keys(OBJECTS) as GarageObject[]) out[key] = this.project(OBJECTS[key]);
    const f = this.lastFrame;
    out.rider = f ? this.project({ min: [f.x - 0.28, 0, f.z - 0.2], max: [f.x + 0.28, 1.85, f.z + 0.2] }) : null;
    return out;
  }

  /** Où sont les places des amis à l'écran. */
  visitorRects(): (ScreenRect | null)[] {
    return VISITOR_PLACES.map((b) => (this.outside.away ? null : this.project(b)));
  }

  private project(b: Box): ScreenRect | null {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [x, y, z] of cornersOf(b)) {
      this.v.set(x, y, z).project(this.camera);
      if (this.v.z > 1) return null;
      const sx = ((this.v.x + 1) / 2) * this.size.w;
      const sy = ((1 - this.v.y) / 2) * this.size.h;
      x0 = Math.min(x0, sx);
      y0 = Math.min(y0, sy);
      x1 = Math.max(x1, sx);
      y1 = Math.max(y1, sy);
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  /**
   * Les matières compilées d'avance, sans figer la page : sinon le premier rendu les compile toutes d'un bloc. À appeler
   * une fois la taille et le contenu donnés.
   */
  async prepare(onProgress?: (ratio: number) => void): Promise<void> {
    const progressed = (e: ProgressEvent) => onProgress?.(e.loaded / Math.max(1, e.total));
    await compileOverlapped(this.renderer, () => this.renderer.compileAsync(this.scene, this.camera, null, progressed)).catch((e: unknown) => console.warn('garage : précompilation impossible', e));
  }

  /**
   * Ce que la première image ne montre pas, en tâche de fond : le modèle des amis, puis les matières de tout ce qui est
   * caché (dehors, amis, carton, appareils à venir), qui sinon figeaient l'image à leur première apparition.
   */
  async warm(): Promise<void> {
    try {
      const avatar = await loadGarageFriendAvatar();
      if (this.disposed) return disposeTree(avatar);
      this.friendAvatar = avatar;
      this.outside.setRiders({ bike: this.bikeModel, avatar });
    } catch (e) {
      console.warn('garage : modèle des amis indisponible', e);
    }
    // En rendu logiciel, compiler d'avance coûte plus qu'il ne rend : chaque matière attendra son tour d'être vue.
    if (!this.slow) await compileRest(this.renderer, this.scene, this.camera, () => !this.disposed);
  }

  /** Se tient quand le GPU a fini de dessiner ce qui lui a été demandé (aussitôt en WebGL2, qui ne le dit pas). */
  async presented(): Promise<void> {
    const device = (this.renderer.backend as unknown as { device?: { queue: { onSubmittedWorkDone(): Promise<unknown> } } }).device;
    await device?.queue.onSubmittedWorkDone();
  }

  /** Rend tout : géométries, matières, textures, canevas peints, modèles, et le moteur avec son contexte graphique. */
  dispose(): void {
    this.disposed = true;
    this.outside.dispose(); // les combinaisons en cours de construction s'arrêtent
    disposeTree(this.scene);
    for (const model of this.bikes.values()) disposeTree(model);
    if (this.friendAvatar) disposeTree(this.friendAvatar);
    if (this.friendRunnerSource) disposeTree(this.friendRunnerSource);
    for (const bike of this.friendBikeSources) disposeTree(bike);
    disposeTree(this.avatar);
    if (this.runnerSource) disposeTree(this.runnerSource);
    this.scene.clear();
    this.boards.clear();
    for (const c of [this.boardCanvas, this.blankCanvas, this.posterCanvas, this.screenCanvas, this.recordsCanvas, ...this.wallCanvases]) c.width = c.height = 0;
    this.release();
  }
}

/** Détruit les géométries, les matières et leurs textures de tout ce qui pend sous `root`. */
function disposeTree(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh & { skeleton?: THREE.Skeleton; shadow?: { dispose(): void } };
    mesh.geometry?.dispose();
    mesh.skeleton?.dispose();
    mesh.shadow?.dispose();
    for (const m of [mesh.material ?? []].flat()) {
      (m as THREE.MeshStandardMaterial).map?.dispose();
      m.dispose();
    }
  });
}

/** Le moteur dessine-t-il sans vrai GPU (SwiftShader, llvmpipe, adaptateur de secours WebGPU) ? */
function softwareRendering(renderer: THREE.WebGPURenderer): boolean {
  const backend = renderer.backend as unknown as {
    gl?: WebGL2RenderingContext;
    device?: { adapterInfo?: { isFallbackAdapter?: boolean; architecture?: string; description?: string; vendor?: string } };
  };
  const SOFT = /swiftshader|llvmpipe|softpipe|software/i;
  const info = backend.device?.adapterInfo;
  if (info) return !!info.isFallbackAdapter || SOFT.test(`${info.architecture ?? ''} ${info.description ?? ''} ${info.vendor ?? ''}`);
  const gl = backend.gl;
  if (!gl) return false;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
  return SOFT.test(name);
}
