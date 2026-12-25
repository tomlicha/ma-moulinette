import * as THREE from 'three/webgpu';
import { bendView } from '../core/road-bend';
import type { RemoteRiderView } from '../../infra/net/world-client';
import type { RiderAssets } from '../core/assets';
import { Rider } from './rider';
import { lightRiderAssets } from './light-assets';
import { kitOfRider } from './rider-kit';
import { kitFor } from './jersey';
import { Runner } from './runner';
import { ACTIVITY_LABEL, isParked, type Activity, type LookSport } from '../../domain/progress/wardrobe/look';
import type { Wardrobe } from '../../domain/progress/wardrobe/saved';
import type { BikeModel } from '../../domain/progress/wardrobe/bike-model';
import { nextGait } from '../../domain/run/stride';
import { declutter, laneOf } from './others-model';
import { forwardOf, ROAD_HALF, sideOf, type WorldLayout } from '../world/world-layout';
import { poseOnRoad, steerOf } from './road-pose';
import type { Surface } from '../../domain/course/velodrome-track';
import type { Figure } from '../../shared/figure';

export { laneOf } from './others-model';

/** Au-delà de cette distance du joueur, un autre coureur n'est plus dessiné, en m. */
export const SHOW_WITHIN_M = 220;
/** Coureurs dessinés au plus : les plus proches. Chacun est un squelette animé et une ombre. */
export const MAX_SHOWN = 16;
/** Les plus proches gardent le modèle complet ; au-delà, le modèle allégé (`light-assets`). */
const FULL_DETAIL = 3;
/** Un coureur complet le reste jusqu'à ce rang : deux voisins à la même distance n'échangent pas leur modèle sans cesse. */
const KEEP_DETAIL = FULL_DETAIL + 1;
/** Les noms disparaissent au-delà de cette distance, en m : plus loin, ils s'empilent sans rien dire. */
export const TAG_WITHIN_M = 140;
/** Raideur du suivi du cap, en 1/s (comme le joueur local). */
const HEADING_RATE = 5;
/** Un nom plus près de la caméra que cela, ou derrière elle, n'est pas montré, en m. */
const NEAR_TAG_M = 0.5;
/** Hauteur du nom au-dessus de la route, en m. */
const TAG_HEIGHT_M = 2;
/** Un coureur garé se tient sur l'accotement, à cela de la chaussée, et les garés d'un même endroit s'égrènent le long de la route, en m. */
const VERGE_OUT_M = 0.45;
const VERGE_STEP_M = 1.4;
/** La pièce du vestiaire qui est le vélo de triathlon : lue sans le catalogue, chargé à part. */
const TRI_PIECE = 'velo-triathlon';
/** Taille d'un coureur à pied, en m : elle décide de la vitesse où il passe de la marche à la course. */
const HEIGHT_M = 1.75;

/** Nom d'un coureur et sa place à l'écran, pour le HUD (pixels CSS du canevas). */
export interface RiderTag {
  slot: number;
  name: string;
  x: number;
  y: number;
  /** Distance au joueur, en m. */
  distanceM: number;
  /** Ce qu'il fait, sous son nom. */
  doing?: string;
  /** Le meneur de la séance de groupe : son nom est posé au-dessus de sa couronne et passe avant les autres. */
  leader?: true;
}

const wrapPi = (a: number) => {
  let x = (a + Math.PI) % (2 * Math.PI);
  if (x < 0) x += 2 * Math.PI;
  return x - Math.PI;
};

/** Un coureur posé dans la scène (coordonnées du monde dessiné). */
export interface PlacedRider {
  slot: number;
  name: string;
  x: number;
  y: number;
  z: number;
  distanceM: number;
  activity?: Activity;
}

interface Shown {
  body: Rider | Runner;
  sport: LookSport;
  figure: Figure;
  heading: number;
  ready: boolean;
  light: boolean;
  /** Parmi les plus proches : complet, et le reste tant qu'il ne recule pas au-delà de `KEEP_DETAIL`. */
  close: boolean;
  /** Le vélo monté. */
  bike: BikeModel;
  /** Ce qui est peint sur lui : on ne repeint que si cela change. */
  worn?: { outfit: Wardrobe['outfit']; name: string; prints: boolean };
  gait: Parameters<Runner['animate']>[2];
}

/**
 * Les autres coureurs dans la scène : un `Rider` (à vélo) ou un `Runner` (à pied) par coureur proche, créé à l'arrivée, retiré au départ ou quand il
 * s'éloigne. Les positions viennent du client réseau (déjà lissées) ; ici on ne fait que les poser sur le relief
 * dessiné, comme le joueur local, et animer le pédalage à leur cadence.
 */
export class OthersLayer {
  readonly group = new THREE.Group();
  private readonly shown = new Map<number, Shown>();
  private readonly tmp = new THREE.Vector3();
  private readonly surf: Surface = { lift: 0, bank: 0 };
  /** Les modèles de chaque personnage, une fois chargés ; celui d'origine est donné à la construction. */
  private readonly models = new Map<Figure, RiderAssets>();
  private readonly loading = new Set<Figure>();
  /** Les modèles allégés de chaque personnage, une fois calculés. */
  private readonly lightModels = new Map<string, RiderAssets>();
  private readonly lightening = new Set<string>();
  /** Les autres coureurs projettent une ombre (`setShadows`). */
  private shadows = true;
  /** Les modèles des coureurs à pied ; `null` : indisponible, ses coureurs sont dessinés à vélo. */
  private readonly runners = new Map<Figure, THREE.Group | null>();
  private readonly loadingRunners = new Set<Figure>();
  private readonly triModels = new Map<string, RiderAssets>();
  /** Le vélo de triathlon, chargé au premier coureur qui l'a choisi ; `null` : indisponible. */
  private triBike?: THREE.Group | null;
  private loadingTri = false;

  /**
   * `loadAssets` : charge le modèle d'un autre personnage à la première coureuse ; sans lui, tous ont celui d'origine.
   * `loadRunner` : de même pour les coureurs à pied, au premier qui court ; `prepare` compile ses matières avant qu'il
   * paraisse, pour que l'image ne se fige pas.
   */
  constructor(
    assets: RiderAssets,
    private readonly layout: WorldLayout,
    private readonly laneM: number,
    private readonly loadAssets?: (figure: Figure) => Promise<RiderAssets>,
    private readonly lighten: (full: RiderAssets) => Promise<RiderAssets> = lightRiderAssets,
    private readonly loadRunner?: (figure: Figure) => Promise<THREE.Group>,
    private readonly prepare?: (o: THREE.Object3D) => Promise<unknown>,
    private readonly loadBike?: (model: BikeModel) => Promise<THREE.Group>,
  ) {
    this.models.set('m', assets);
  }

  /** Le modèle du personnage `figure` ; `undefined` le temps de le charger (le coureur attend pour paraître). */
  private modelOf(figure: Figure): RiderAssets | undefined {
    const model = this.models.get(figure);
    if (model || this.loading.has(figure)) return model;
    if (!this.loadAssets) {
      const origin = this.models.get('m')!;
      this.models.set(figure, origin);
      return origin;
    }
    this.loading.add(figure);
    this.loadAssets(figure)
      .then((a) => this.models.set(figure, a))
      .catch(() => this.models.set(figure, this.models.get('m')!)); // plutôt le modèle d'origine qu'un coureur absent
    return undefined;
  }

  /**
   * Le modèle allégé d'un personnage et de son vélo (`key`), calculé à sa première rencontre (rouler seul ne coûte rien) ; en attendant, ou s'il
   * échoue, ses coureurs sont complets.
   */
  private prepareLight(key: string, full: RiderAssets): void {
    if (this.lightening.has(key)) return;
    this.lightening.add(key);
    void this.lighten(full).then(
      (light) => this.lightModels.set(key, light),
      () => {},
    );
  }

  /** Le vélo que monte ce coureur : celui de triathlon s'il l'a choisi et qu'il est là, la route en attendant. */
  private bikeOf(outfit: Wardrobe['outfit']): BikeModel {
    if (outfit.bike !== TRI_PIECE) return 'road';
    if (this.triBike) return 'tri';
    if (this.triBike === undefined && !this.loadingTri && this.loadBike) {
      this.loadingTri = true;
      this.loadBike('tri')
        .then((bike) => (this.triBike = bike))
        .catch(() => (this.triBike = null));
    }
    return 'road';
  }

  /** Les modèles complets de ce personnage avec ce vélo ; `undefined` tant qu'il n'est pas là. */
  private assetsOf(figure: Figure, bike: BikeModel): RiderAssets | undefined {
    const assets = this.models.get(figure);
    if (bike === 'road' || !assets) return assets;
    const key = `${figure}/tri` as const;
    let tri = this.triModels.get(key);
    if (!tri) this.triModels.set(key, (tri = { bike: this.triBike!, avatar: assets.avatar }));
    return tri;
  }

  /** Le modèle à pied de `figure` ; `undefined` le temps de le charger, `null` s'il est indisponible. */
  private runnerOf(figure: Figure): THREE.Group | null | undefined {
    const model = this.runners.get(figure);
    if (model !== undefined || this.loadingRunners.has(figure)) return model;
    if (!this.loadRunner) return null;
    this.loadingRunners.add(figure);
    this.loadRunner(figure)
      .then(async (avatar) => {
        if (this.prepare) {
          const sample = new Runner(avatar);
          await this.prepare(sample.group).catch(() => {});
          sample.dispose();
        }
        this.runners.set(figure, avatar);
      })
      .catch(() => this.runners.set(figure, null));
    return undefined;
  }

  /** Nombre de coureurs actuellement dans la scène. */
  get count(): number {
    return this.shown.size;
  }

  /** Retire (ou rend) l'ombre des autres coureurs, présents et à venir : sur un appareil à la peine, en groupe. */
  setShadows(on: boolean): void {
    this.shadows = on;
    for (const s of this.shown.values()) s.body.castShadows(on);
  }

  /**
   * Pose les coureurs de `riders` autour du joueur en `self` ; renvoie les plus proches, ceux qui sont dessinés.
   * `lanes` : leur place en travers ; `driftOf` : la vitesse à laquelle ils en changent, en m/s.
   */
  place(
    dtS: number,
    riders: readonly RemoteRiderView[],
    self: THREE.Vector3,
    lanes?: ReadonlyMap<number, number>,
    keepSlot?: number,
    driftOf?: (slot: number) => number,
  ): PlacedRider[] {
    const near: { r: RemoteRiderView; dist: number }[] = [];
    for (const r of riders) {
      const dist = Math.hypot(r.point.x - self.x, r.point.z - self.z);
      if (dist <= SHOW_WITHIN_M) near.push({ r, dist });
    }
    // Les garés passent après tous les autres : ils ne prennent la place de personne.
    near.sort((a, b) => Number(isParked(a.r)) - Number(isParked(b.r)) || a.dist - b.dist);
    const kept = near.findIndex((n) => n.r.slot === keepSlot);
    if (kept >= MAX_SHOWN) near[MAX_SHOWN - 1] = near[kept]!; // le meneur prend la place du plus lointain
    near.length = Math.min(near.length, MAX_SHOWN);

    const keep = new Set(near.map((n) => n.r.slot));
    for (const [slot, s] of this.shown) {
      if (keep.has(slot)) continue;
      this.remove(slot, s);
    }

    const placed: PlacedRider[] = [];
    for (const [rank, { r, dist }] of near.entries()) {
      let s = this.shown.get(r.slot);
      // À pied, si le modèle est là ; en attendant, le coureur garde son corps d'avant (ou attend pour paraître).
      const onFoot = r.sport === 'run' ? this.runnerOf(r.figure) : null;
      const sport: LookSport | undefined = onFoot ? 'run' : onFoot === null ? 'bike' : s?.sport;
      if (!sport) continue;
      const bike: BikeModel = sport === 'bike' ? this.bikeOf(r.outfit) : 'road';
      const full = sport === 'bike' && this.modelOf(r.figure) ? this.assetsOf(r.figure, bike) : undefined;
      if (full) this.prepareLight(`${r.figure}/${bike}`, full);
      // Un nouveau personnage ne paraît qu'une fois son modèle chargé ; d'ici là, le coureur garde l'ancien, ou attend.
      const figure = (sport === 'run' ? onFoot : full) ? r.figure : s?.figure;
      if (!figure) continue;
      const close: boolean = rank < FULL_DETAIL || (!!s?.close && rank < KEEP_DETAIL);
      const lightModel = sport === 'bike' && !close ? this.lightModels.get(`${figure}/${bike}`) : undefined;
      const light = !!lightModel;
      const model = sport === 'bike' ? (lightModel ?? this.assetsOf(figure, bike)!) : undefined;
      const previous = s && (s.sport !== sport || s.light !== light) ? s : undefined;
      if (previous) {
        this.remove(r.slot, previous);
        s = undefined;
      }
      if (!s) {
        const body = model ? new Rider(model, kitFor(r.slot)) : new Runner(this.runners.get(figure)!);
        body.castShadows(this.shadows);
        s = { body, sport, figure, bike, heading: previous?.heading ?? r.point.heading, ready: !!previous, light, close, gait: previous?.gait ?? 'stand' };
        if (body instanceof Rider && previous?.body instanceof Rider) body.setCrank(previous.body.crankAngle); // le pédalage continue
        this.shown.set(r.slot, s);
        this.group.add(body.group);
      } else {
        // Il a changé de personnage ou de vélo : le nouveau modèle remplace l'ancien sur place.
        if (s.figure !== figure) s.body.setAvatar(model ? model.avatar : this.runners.get(figure)!);
        if (s.bike !== bike && model) (s.body as Rider).setBike(model.bike);
        s.figure = figure;
        s.bike = bike;
      }
      s.close = close;
      if (s.worn?.outfit !== r.outfit || s.worn.name !== r.name || s.worn.prints !== close) {
        s.worn = { outfit: r.outfit, name: r.name, prints: close };
        const kit = kitOfRider({ slot: r.slot, name: r.name, sport, outfit: r.outfit }, close);
        if (s.body instanceof Rider) s.body.dress(kit);
        else s.body.material.paint(kit);
      }
      s.heading = s.ready ? s.heading + wrapPi(r.point.heading - s.heading) * (1 - Math.exp(-dtS * HEADING_RATE)) : r.point.heading;
      s.ready = true;

      const parked = isParked(r);
      const side = sideOf(s.heading);
      const forward = forwardOf(s.heading);
      const lane = parked ? Math.sign(this.laneM) * (ROAD_HALF + VERGE_OUT_M) : (lanes?.get(r.slot) ?? laneOf(r.slot, this.laneM));
      const along = parked ? ((r.slot % 5) - 2) * VERGE_STEP_M : 0;
      const x = r.point.x + side.x * lane + forward.x * along;
      const z = r.point.z + side.z * lane + forward.z * along;
      // Piste de vélodrome : plus haut sur le béton relevé, penché avec le dévers.
      const surf = this.layout.surfaceAt(x, z, this.surf);
      const ground = this.layout.roadY(r.point.edgeId, r.point.y, r.point.x, r.point.z);
      const y = ground + surf.lift;
      if (s.body instanceof Rider) {
        const rise = this.layout.roadY(r.point.edgeId, r.point.y + (2 * r.gradePct) / 100, r.point.x, r.point.z) - ground; // montée sur 2 m, relief exagéré compris
        poseOnRoad(s.body.group, { x, y: y + 0.04, z }, s.heading, rise, surf.bank, steerOf(parked ? 0 : (driftOf?.(r.slot) ?? 0), r.speedMs));
        s.body.animate(dtS, r.riding ? r.cadenceRpm : 0, r.speedMs, false, parked ? 1 : 0);
      } else {
        // Un coureur reste debout : ni pente ni dévers sur son corps.
        poseOnRoad(s.body.group, { x, y: y + 0.04, z }, s.heading, 0, 0, steerOf(0, r.speedMs));
        s.gait = r.riding ? nextGait(s.gait, r.speedMs, HEIGHT_M) : 'stand';
        s.body.animate(dtS, r.riding ? r.cadenceRpm : 0, s.gait, r.speedMs);
      }
      placed.push({ slot: r.slot, name: r.name, x, y, z, distanceM: dist, activity: r.activity });
    }
    return placed;
  }

  /** La tête du coureur `slot`, dans le monde ; `undefined` s'il n'est pas dessiné. */
  headOf(slot: number, out: THREE.Vector3): THREE.Vector3 | undefined {
    return this.shown.get(slot)?.body.group.getObjectByName('head')?.getWorldPosition(out);
  }

  /** Ce que porte chaque coureur dessiné (scénarios de bout en bout). */
  state(): { slot: number; sport: LookSport; prints: boolean; wearer: string; jersey?: number }[] {
    return [...this.shown].map(([slot, s]) => {
      const { wearer, jersey } = s.body.material.worn;
      return { slot, sport: s.sport, prints: s.close, wearer: wearer ?? '', ...(jersey?.color !== undefined && { jersey: jersey.color as number }) };
    });
  }

  private remove(slot: number, s: Shown): void {
    this.group.remove(s.body.group);
    s.body.dispose();
    this.shown.delete(slot);
  }

  /**
   * Noms à afficher : les coureurs proches et visibles, avec leur place à l'écran (`width` × `height`, pixels CSS du canevas).
   * Le nom du `leader` passe en premier, à la hauteur `topY` (au-dessus de sa couronne), quelle que soit sa distance.
   */
  tags(placed: readonly PlacedRider[], camera: THREE.Camera, width: number, height: number, leader?: { slot: number; topY: number }): RiderTag[] {
    const tags: RiderTag[] = [];
    for (const p of placed) {
      const lead = p.slot === leader?.slot;
      if (!lead && p.distanceM > TAG_WITHIN_M) continue;
      // Profondeur dans le repère de la caméra d'abord : `project` renvoie des coordonnées inversées, et pas toujours
      // hors de [−1, 1], pour un point derrière la caméra (un coureur qu'on vient de dépasser).
      this.tmp.set(p.x, lead ? leader!.topY : p.y + TAG_HEIGHT_M, p.z).applyMatrix4(camera.matrixWorldInverse);
      if (this.tmp.z > -NEAR_TAG_M) continue;
      bendView(this.tmp, camera).applyMatrix4(camera.projectionMatrix);
      if (Math.abs(this.tmp.x) > 1.05 || Math.abs(this.tmp.y) > 1.05) continue;
      const tag: RiderTag = {
        slot: p.slot,
        name: p.name,
        x: ((this.tmp.x + 1) / 2) * width,
        y: ((1 - this.tmp.y) / 2) * height,
        distanceM: p.distanceM,
        ...(p.activity && { doing: ACTIVITY_LABEL[p.activity] }),
      };
      if (lead) tags.unshift({ ...tag, leader: true });
      else tags.push(tag);
    }
    return declutter(tags); // `placed` va du plus proche au plus loin : le proche garde son nom
  }

  dispose() {
    for (const s of this.shown.values()) s.body.dispose();
    this.shown.clear();
    this.group.clear();
  }
}
