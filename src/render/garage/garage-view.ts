import * as THREE from 'three/webgpu';
import type { GarageFrame } from '../../domain/garage/director';
import { cornersOf, OBJECTS, SPOTS, VISITOR_PLACES, type Box, type GarageItem, type GarageObject } from '../../domain/garage/layout';
import { loadGarageAssets, loadGarageFriendAvatar } from '../core/assets';
import { compileRest } from '../core/precompile';
import type { Kit } from '../core/region-material';
import { releasable } from '../core/release';
import { createRenderer } from '../core/renderer';
import { TRAINER_AXLE_Y } from './garage-trainer';
import { BIKE_NODE } from '../core/asset-contract';
import { RegionMaterial } from '../core/region-material';
import type { ChaseStart } from '../core/ride-feel';
import { readBikeFit } from '../riders/rider';
import { v3 } from '../riders/rider-pose';
import { DetachedBike } from './garage-bike';
import { blendFrames, chaseFrame, garageCamera, type CameraFrame } from './garage-camera';
import { GarageOutside, type OutsideFriend } from './garage-outside';
import { GarageRider } from './garage-rider';
import { buildGarageRoom, type GarageRoom } from './garage-room';
import { drawBoard, drawPoster, drawScreen, makeCanvas, type BoardContent, type PosterContent, type ScreenLine } from './garage-textures';

/** Un rectangle à l'écran, en pixels CSS depuis le coin du canevas. */
export interface ScreenRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type GarageTarget = GarageObject | 'rider';

/**
 * La porte pendant un départ (docs/superpowers/specs/2026-12-08-porte-sur-le-monde-design.md). `off` : comme avant, dehors
 * générique et éblouissement. `closed` : porte baissée (même levée pour les amis), dehors caché. `open` : la porte se lève
 * sur ce qui est dessous (la route, dans le canevas d'en dessous) : fond et ouverture transparents.
 */
export type PortalState = 'off' | 'closed' | 'open';

/** Ouverture des portes du placard, en radians. */
const DOOR_SWING = 1.85;
/** Vitesse de la porte du garage, en ouvertures par seconde. */
const DOOR_RATE = 1.4;

/**
 * Le garage de l'accueil en 3D (docs/design/accueil-garage.md) : la pièce, le vélo sur son trainer, le personnage, et ce
 * que peignent le tableau, l'affiche et l'écran. Elle ne décide rien : on lui dit ce qui est installé et ce qui est écrit,
 * et elle joue l'image du metteur en scène (`show`). Elle dit où sont ses objets à l'écran (`rects`), pour qu'on y pose
 * des boutons. Elle ne dessine que quand on le lui demande.
 */
export class GarageView {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(36, 16 / 10, 0.1, 60);
  private readonly boardCanvas = makeCanvas(1024, 640);
  private readonly blankCanvas = makeCanvas(1024, 640);
  private readonly posterCanvas = makeCanvas(512, 732);
  private readonly screenCanvas = makeCanvas(512, 352);
  private readonly room: GarageRoom;
  private readonly rider: GarageRider;
  private readonly bike: THREE.Object3D;
  /** Le vélo hors du trainer (poussé, monté), avec sa roue arrière : prêt et caché dès la construction. */
  private readonly rideBike: DetachedBike;
  private readonly boards = new Map<string, BoardContent | null>();
  /** La séance peinte sur la texture du tableau. */
  private drawn = '\0';
  private lastFrame: GarageFrame | undefined;
  private items: Record<GarageItem, boolean> = { trainer: false, hr: false, footpod: false, treadmill: false };
  private doorOpen = false;
  /** Le départ vers la route est en cours : la porte est levée, le dehors surexposé. */
  private departing = false;
  /** Part de lumière du dehors (0 : le jour, 1 : le blanc chaud du départ). */
  private glow = 0;
  /** Les amis pédalent (non : GPU qui peine ou mouvements réduits). */
  private animated = true;
  private readonly outside: GarageOutside;
  private doorLift = 0;
  private posterPop = 1;
  private disposed = false;
  private size = { w: 1, h: 1 };
  private readonly v = new THREE.Vector3();
  /** Le ciel, vu par la verrière et au-delà des murs. */
  private readonly sky = new THREE.Color(0x8cc8ef);
  private portal: PortalState = 'off';
  /** L'avatar de la route a pris le relais au seuil : le personnage et son vélo ne se dessinent plus ici. */
  private riderHidden = false;
  private lastCamera: CameraFrame = garageCamera(16 / 10);

  private constructor(
    private readonly renderer: THREE.WebGPURenderer,
    private readonly avatar: THREE.Group,
    private readonly bikeModel: THREE.Group,
  ) {
    this.scene.background = this.sky;
    drawBoard(this.blankCanvas, null, 0);
    this.room = buildGarageRoom({ board: this.boardCanvas, blankBoard: this.blankCanvas, poster: this.posterCanvas, screen: this.screenCanvas });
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

    // Le vélo, posé sur le trainer : roue arrière ôtée (trainer à entraînement direct), roue avant vers +x.
    const material = new RegionMaterial();
    this.bike = bikeModel.clone(true);
    this.bike.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.material = material;
      mesh.castShadow = true;
    });
    const rear = this.bike.getObjectByName(BIKE_NODE.rearWheel);
    const axle = rear ? rear.position.clone() : new THREE.Vector3(0, 0.34, -0.41);
    if (rear) rear.visible = false;
    this.bike.rotation.y = Math.PI / 2;
    this.bike.position.set(this.room.bikeAt.x - axle.z, TRAINER_AXLE_Y - axle.y, this.room.bikeAt.z);
    this.room.trainer.add(this.bike);
    this.bike.position.sub(this.room.trainer.position);
    // Le même vélo, détaché du trainer, roue arrière comprise : il part de là où était celui du trainer.
    const onTrainer = { x: this.room.bikeAt.x - axle.z, z: this.room.bikeAt.z, yaw: Math.PI / 2 };
    this.rideBike = new DetachedBike(bikeModel, material, onTrainer);
    this.scene.add(this.rideBike.group);

    this.outside = new GarageOutside();
    this.scene.add(this.outside.group);

    // Où est le pied du vélo, vu du personnage à la place où il le décroche (`left` : sa gauche, `ahead` : devant lui).
    const bikeSpot = SPOTS.bike;
    const dx = onTrainer.x - bikeSpot.x;
    const dz = onTrainer.z - bikeSpot.z;
    const ahead = dx * Math.sin(bikeSpot.yaw) + dz * Math.cos(bikeSpot.yaw);
    const left = dx * Math.cos(bikeSpot.yaw) - dz * Math.sin(bikeSpot.yaw);
    this.rider = new GarageRider(avatar, { fit: readBikeFit(bikeModel), onTrainer: v3(left, 0, ahead) });
    this.scene.add(this.rider.group);
    this.bikeMaterial = material;

    this.room.revealBoard(0);
    // L'affiche attend son dessin (images chargées à part) : papier crème en attendant, jamais un carré noir.
    const pg = this.posterCanvas.getContext('2d')!;
    pg.fillStyle = '#fffdf8';
    pg.fillRect(0, 0, this.posterCanvas.width, this.posterCanvas.height);
    drawScreen(this.screenCanvas, 'Connexions', []);
    this.setItems(this.items);
  }

  private readonly bikeMaterial: RegionMaterial;

  /** Crée la vue sur `canvas` : moteur de rendu, modèles (personnage, vélo). */
  static async create(canvas: HTMLCanvasElement): Promise<GarageView> {
    const [{ renderer }, { avatar, bike }] = await Promise.all([createRenderer(canvas, false, { alpha: true }), loadGarageAssets()]);
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, coarse ? 1.5 : 2));
    const release = releasable(renderer);
    const view = new GarageView(renderer, avatar, bike);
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
  /** Définition hors départ par la porte ; pendant, 1:1 (mesure du 8/12, docs/performance.md). */
  private baseRatio = 1;

  /** L'appareil peine : définition 1:1 et plus d'ombres portées. */
  economize(): void {
    this.animated = false;
    this.baseRatio = 1;
    this.renderer.setPixelRatio(1);
    this.renderer.shadowMap.enabled = false;
    this.resize(this.size.w, this.size.h);
  }

  /** La porte pendant un départ (`PortalState`). */
  setPortal(s: PortalState): void {
    this.portal = s;
    const see = s === 'open';
    this.scene.background = see ? null : this.sky;
    this.renderer.setClearAlpha(see ? 0 : 1);
    const ratio = s === 'off' ? this.baseRatio : 1;
    if (this.renderer.getPixelRatio() !== ratio) {
      this.renderer.setPixelRatio(ratio);
      this.resize(this.size.w, this.size.h);
    }
  }

  setRiderHidden(on: boolean): void {
    this.riderHidden = on;
    // Le vélo détaché, lui, reprend sa visibilité à chaque image (`DetachedBike.show`).
    if (!on) this.rider.group.visible = true;
  }

  /** Le cadrage de la dernière image : la route le reprend, ramené dans le monde. */
  cameraFrame(): CameraFrame {
    return this.lastCamera;
  }

  /** Où va la porte : levée, ou baissée. */
  private doorTarget(): number {
    if (this.portal === 'closed') return 0;
    if (this.portal === 'open') return 1;
    return this.doorOpen || this.departing ? 1 : 0;
  }

  /** L'éblouissement du dehors générique, seulement sans porte sur le monde. */
  private glowTarget(): number {
    return this.portal === 'off' && this.departing ? 1 : 0;
  }

  /** Ce qui est installé : vélo sur son trainer, tapis, ceinture cardio et capteur sur le personnage. */
  setItems(items: Record<GarageItem, boolean>): void {
    this.items = { ...items };
    this.room.trainer.visible = items.trainer;
    this.room.ghostTrainer.visible = !items.trainer;
    this.room.treadmill.visible = items.treadmill;
    this.room.ghostTreadmill.visible = !items.treadmill;
    this.rider.setWorn({ hr: items.hr, footpod: items.footpod });
  }

  /** Ce que désigne une clé du tableau (`null` : sortie libre). */
  setBoardContent(key: string, content: BoardContent | null): void {
    this.boards.set(key, content);
    if (this.drawn === key) this.drawn = '\0'; // à repeindre
  }

  async setPoster(content: PosterContent): Promise<void> {
    await drawPoster(this.posterCanvas, content);
    this.room.poster.texture.needsUpdate = true;
    this.posterPop = 0;
  }

  setScreen(title: string, lines: ScreenLine[]): void {
    drawScreen(this.screenCanvas, title, lines);
    this.room.screen.texture.needsUpdate = true;
  }

  setNews(on: boolean): void {
    this.room.newsDot.visible = on;
  }

  /** La porte du garage et, dehors, les amis ; `animate` : faux en mouvements réduits. */
  setDoor(open: boolean, friends: readonly OutsideFriend[], animate: boolean): void {
    this.doorOpen = open;
    if (!animate) this.animated = false;
    if (open) this.outside.setFriends(friends);
  }

  dress(kit: Kit): void {
    this.rider.dress(kit);
    this.bikeMaterial.paint(kit);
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

  /** Le cadrage du garage ; en partant (`chase` de l'image), mêlé à la poursuite de la route. */
  private placeCamera(f: GarageFrame | undefined): void {
    const aspect = this.size.w / this.size.h;
    let c: CameraFrame = garageCamera(aspect);
    if (f && f.chase > 0 && this.chase) c = blendFrames(c, chaseFrame(f, this.chase), f.chase);
    this.camera.fov = c.fov;
    this.camera.aspect = aspect;
    this.camera.position.set(c.position.x, c.position.y, c.position.z);
    this.camera.lookAt(c.target.x, c.target.y, c.target.z);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.lastCamera = c;
  }

  /** Joue l'image `f` du metteur en scène, `dtS` après la précédente, et dessine. */
  show(f: GarageFrame, dtS: number): void {
    this.lastFrame = f;
    this.rider.animate(dtS, f);
    const [left, right] = this.room.lockerDoors;
    left.rotation.y = -f.doorOpen * DOOR_SWING;
    right.rotation.y = f.doorOpen * DOOR_SWING;
    // Le vélo : sur le trainer, ou détaché (à la main, monté) ; le trainer reste à sa place, vide.
    this.bike.visible = f.bike.on === 'trainer';
    this.rideBike.show(f.bike, dtS, f.speed, this.rider.crankAngle);
    // La porte se lève à l'ouverture demandée ou au départ ; le dehors s'éblouit avec elle, sans toucher aux amis.
    this.departing = f.exitDoor;
    const lift = this.doorTarget();
    this.doorLift += Math.sign(lift - this.doorLift) * Math.min(Math.abs(lift - this.doorLift), dtS * DOOR_RATE);
    const glow = this.glowTarget();
    this.glow += Math.sign(glow - this.glow) * Math.min(Math.abs(glow - this.glow), dtS * DOOR_RATE);
    this.outside.setGlow(this.glow);
    this.room.setDoor(this.doorLift);
    this.outside.group.visible = this.portal === 'off' && this.doorLift > 0;
    if (this.riderHidden) this.rider.group.visible = this.rideBike.group.visible = false;
    if (this.animated) this.outside.animate(dtS);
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
    if (f.chase > 0) this.placeCamera(f);
    this.renderer.render(this.scene, this.camera);
  }

  /** Il reste un mouvement à finir sans que le metteur en scène bouge (fondu d'un geste, porte, affiche). */
  get settling(): boolean {
    const door = Math.abs(this.doorLift - this.doorTarget()) > 1e-3;
    const dazzle = Math.abs(this.glow - this.glowTarget()) > 1e-3;
    // Porte ouverte sur la route : la route se dessine à chaque image du garage (departure-kit.ts), le monde ne se fige pas.
    // Porte baissée aussi : la sonde mesure les deux scènes ensemble, il faut que le garage dessine.
    if (this.portal !== 'off') return true;
    return this.rider.settling || this.rideBike.easing || this.posterPop < 1 || door || dazzle || (this.animated && this.outside.pedalling);
  }

  /** Au repos, dans combien de ms quelque chose bougera de soi-même (un coup d'œil du personnage). */
  get idleWakeMs(): number | undefined {
    return this.rider.idleWakeMs;
  }

  /** Où sont les objets à l'écran (pixels CSS) ; le personnage d'après sa dernière place. */
  rects(): Record<GarageTarget, ScreenRect | null> {
    const out = {} as Record<GarageTarget, ScreenRect | null>;
    for (const key of Object.keys(OBJECTS) as GarageObject[]) out[key] = this.project(OBJECTS[key]);
    // Pas encore installés : seul leur contour au sol se touche (sinon le tapis absent couvrirait le placard).
    const flat = (b: Box): Box => ({ min: b.min, max: [b.max[0], 0.05, b.max[2]] });
    if (!this.items.trainer) out.bike = this.project(flat(OBJECTS.bike));
    if (!this.items.treadmill) out.treadmill = this.project(flat(OBJECTS.treadmill));
    const f = this.lastFrame;
    out.rider = f ? this.project({ min: [f.x - 0.28, 0, f.z - 0.2], max: [f.x + 0.28, 1.85, f.z + 0.2] }) : null;
    return out;
  }

  /** Où sont les places des amis à l'écran. */
  visitorRects(): (ScreenRect | null)[] {
    return VISITOR_PLACES.map((b) => this.project(b));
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
    await this.renderer.compileAsync(this.scene, this.camera, null, progressed).catch((e: unknown) => console.warn('garage : précompilation impossible', e));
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
    disposeTree(this.scene);
    disposeTree(this.bikeModel);
    if (this.friendAvatar) disposeTree(this.friendAvatar);
    disposeTree(this.avatar);
    this.scene.clear();
    this.boards.clear();
    for (const c of [this.boardCanvas, this.blankCanvas, this.posterCanvas, this.screenCanvas]) c.width = c.height = 0;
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
