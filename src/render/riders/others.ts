import * as THREE from 'three/webgpu';
import type { RemoteRiderView } from '../../infra/net/world-client';
import type { RiderAssets } from '../core/assets';
import { Rider } from './rider';
import { lightRiderAssets, lightRunnerModel } from './light-assets';
import { overFrames } from '../core/over-frames';
import { unveilBikeOptions } from '../core/bike-options';
import type { Prepare } from './chest-logo';
import { kitOfRider } from './rider-kit';
import { Runner, runnerSteps } from './runner';
import { ACTIVITY_LABEL, isParked, type Activity, type LookSport } from '../../domain/progress/wardrobe/look';
import type { Wardrobe } from '../../domain/progress/wardrobe/saved';
import { bikeBuildOf, type BikeBuild } from '../../domain/progress/wardrobe/bike-model';
import { paintsOf } from '../../domain/progress/wardrobe/wardrobe';
import { nextGait } from '../../domain/run/stride';
import { declutter, laneOf } from './others-model';
import { forwardOf, ROAD_HALF, sideOf, type WorldLayout } from '../world/world-layout';
import { CornerLean, poseOnRoad, steerOf } from './road-pose';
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
/** Modèles complets habillés gardés de côté au plus, chacun avec ses textures : les derniers mis de côté. */
const MAX_PARKED = 3;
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

/** Le coureur 3D d'un autre, et ce qui est peint sur lui : on ne repeint que si cela change. */
interface Dressed {
  body: Rider | Runner;
  /** `prints` : peint avec son écusson ou sa combinaison ; sinon ils restent à faire quand il se rapproche. */
  worn: { outfit: Wardrobe['outfit']; name: string; prints: boolean };
}

interface Shown extends Dressed {
  /** Le modèle complet, habillé d'un dessin, mis de côté le temps qu'il est au modèle allégé : à son retour, rien à refaire. */
  parked?: Dressed & { since: number };
  sport: LookSport;
  figure: Figure;
  heading: number;
  /** Son inclinaison dans les virages. */
  cornerLean: CornerLean;
  ready: boolean;
  light: boolean;
  /** Parmi les plus proches : complet, et le reste tant qu'il ne recule pas au-delà de `KEEP_DETAIL`. */
  close: boolean;
  /** La monture. */
  bike: BikeBuild;
  gait: Parameters<Runner['animate']>[2];
}

/** La même allure. La salle redit la tenue dans un objet neuf à chaque changement d'activité : le contenu fait foi. */
const sameLook = (worn: Dressed['worn'], r: RemoteRiderView) =>
  worn.name === r.name && (worn.outfit === r.outfit || JSON.stringify(worn.outfit) === JSON.stringify(r.outfit));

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
  /** Le coureur à pied allégé de chaque personnage, prêt à paraître ; `null` s'il n'a pas pu être fait. */
  private readonly lightRunners = new Map<Figure, THREE.Group | null>();
  private readonly lighteningRunners = new Set<Figure>();
  /** Un coureur par modèle compilé, jamais montré : libéré, le moteur oublierait son programme avec sa matière. */
  private readonly rehearsed: (Rider | Runner)[] = [];
  private disposed = false;
  /** Compte les mises de côté : la plus petite valeur est la plus ancienne. */
  private parkings = 0;
  /** Les modèles de chaque personnage sur une autre monture que la route, par `personnage/monture`. */
  private readonly buildModels = new Map<string, RiderAssets>();
  /** Les montures autres que la route, chacune chargée au premier qui l'a choisie puis compilée ; `null` : indisponible. */
  private readonly builds = new Map<BikeBuild, THREE.Group | null>();
  private readonly loadingBuilds = new Set<BikeBuild>();

  /**
   * `loadAssets` : charge le modèle d'un autre personnage à la première coureuse ; sans lui, tous ont celui d'origine.
   * `loadRunner` : de même pour les coureurs à pied, au premier qui court ; `prepare` compile un coureur à pied ou un
   * dessin neuf avant qu'il paraisse, pour que l'image ne se fige pas.
   * `lightenRunner` : fait le modèle allégé du coureur à pied, au premier qu'on voit au-delà des plus proches.
   */
  constructor(
    assets: RiderAssets,
    private readonly layout: WorldLayout,
    private readonly laneM: number,
    private readonly loadAssets?: (figure: Figure) => Promise<RiderAssets>,
    private readonly lighten: (full: RiderAssets) => Promise<RiderAssets> = lightRiderAssets,
    private readonly loadRunner?: (figure: Figure) => Promise<THREE.Group>,
    private readonly prepare?: Prepare,
    private readonly loadBike?: (build: BikeBuild) => Promise<THREE.Group>,
    private readonly lightenRunner: (full: THREE.Group) => Promise<THREE.Group> = lightRunnerModel,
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
    void this.lighten(full)
      .then(async (light) => {
        if ([...this.builds.values()].includes(full.bike)) await this.rehearseBike(light); // fondu d'un bloc, il a ses propres programmes
        this.lightModels.set(key, light);
      })
      .catch(() => {});
  }

  /** La monture de ce coureur : celle qu'il a choisie si elle est là, la route en attendant. */
  private bikeOf(outfit: Wardrobe['outfit']): BikeBuild {
    const build = bikeBuildOf(paintsOf(outfit));
    if (build === 'road' || this.builds.get(build)) return build;
    if (!this.builds.has(build) && !this.loadingBuilds.has(build) && this.loadBike) {
      this.loadingBuilds.add(build);
      this.loadBike(build)
        .then(async (bike) => {
          await this.rehearseBike({ bike, avatar: this.models.get('m')!.avatar });
          this.builds.set(build, bike);
        })
        .catch((e: unknown) => {
          console.warn(`rendu 3D : monture ${build} indisponible`, e);
          this.builds.set(build, null);
        });
    }
    return 'road';
  }

  /**
   * Avant qu'une autre monture que la route paraisse : montée sur un coureur jamais montré, toutes options dehors, ses poses se
   * calculent et ses programmes se compilent hors de la boucle d'images. Un modèle incomplet échoue ici.
   */
  private async rehearseBike(assets: RiderAssets): Promise<void> {
    if (this.disposed || !this.prepare) return;
    const sample = new Rider(assets);
    this.rehearsed.push(sample);
    unveilBikeOptions(sample.group);
    await this.prepare(sample.group).catch((e: unknown) => console.warn('rendu 3D : préparation du vélo impossible', e)); // il compilera à sa première image
  }

  /** Les modèles complets de ce personnage sur cette monture ; `undefined` tant qu'il n'est pas là. */
  private assetsOf(figure: Figure, build: BikeBuild): RiderAssets | undefined {
    const assets = this.models.get(figure);
    if (build === 'road' || !assets) return assets;
    const key = `${figure}/${build}`;
    let model = this.buildModels.get(key);
    if (!model) this.buildModels.set(key, (model = { bike: this.builds.get(build)!, avatar: assets.avatar }));
    return model;
  }

  /** Le modèle à pied de `figure` ; `undefined` le temps de le charger, `null` s'il est indisponible. */
  private runnerOf(figure: Figure): THREE.Group | null | undefined {
    const model = this.runners.get(figure);
    if (model !== undefined || this.loadingRunners.has(figure)) return model;
    if (!this.loadRunner) return null;
    this.loadingRunners.add(figure);
    this.loadRunner(figure)
      .then(async (avatar) => {
        if (this.disposed) return;
        await this.rehearseRunner(avatar);
        this.runners.set(figure, avatar);
      })
      .catch(() => this.runners.set(figure, null));
    return undefined;
  }

  /**
   * Avant qu'un premier coureur à pied d'un modèle paraisse : ses poses se calculent et son programme se compile hors de
   * la boucle d'images, sur un coureur jamais montré, gardé avec la couche.
   */
  private async rehearseRunner(model: THREE.Group): Promise<void> {
    if (this.disposed || !this.prepare) return;
    const sample = new Runner(model);
    this.rehearsed.push(sample);
    await this.prepare(sample.group).catch((e: unknown) => console.warn('rendu 3D : préparation du coureur impossible', e)); // il compilera à sa première image
  }

  /**
   * Le coureur à pied allégé de `figure`, fait quand on en voit un au-delà des plus proches ; en attendant, ou s'il
   * échoue, ses coureurs sont complets. Ses poses et son écusson se calculent une étape par image, puis il se compile.
   */
  private prepareLightRunner(figure: Figure, full: THREE.Group): void {
    if (this.lighteningRunners.has(figure)) return;
    this.lighteningRunners.add(figure);
    void this.lightenRunner(full)
      .then(async (light) => {
        if (this.disposed) return;
        await overFrames(runnerSteps(light));
        await this.rehearseRunner(light);
        this.lightRunners.set(figure, light);
      })
      .catch((e: unknown) => {
        console.warn('rendu 3D : coureur allégé indisponible', e);
        this.lightRunners.set(figure, null);
      });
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
      const bike: BikeBuild = sport === 'bike' ? this.bikeOf(r.outfit) : 'road';
      const full = sport === 'bike' && this.modelOf(r.figure) ? this.assetsOf(r.figure, bike) : undefined;
      if (full) this.prepareLight(`${r.figure}/${bike}`, full);
      // Un nouveau personnage ne paraît qu'une fois son modèle chargé ; d'ici là, le coureur garde l'ancien, ou attend.
      const figure = (sport === 'run' ? onFoot : full) ? r.figure : s?.figure;
      if (!figure) continue;
      const close: boolean = rank < FULL_DETAIL || (!!s?.close && rank < KEEP_DETAIL);
      if (sport === 'run' && !close) this.prepareLightRunner(figure, this.runners.get(figure)!);
      const lightRunner = sport === 'run' && !close ? this.lightRunners.get(figure) : undefined;
      const lightModel = sport === 'bike' && !close ? this.lightModels.get(`${figure}/${bike}`) : undefined;
      const light = !!(lightModel ?? lightRunner);
      const model = sport === 'bike' ? (lightModel ?? this.assetsOf(figure, bike)!) : undefined;
      const avatar = model ? model.avatar : (lightRunner ?? this.runners.get(figure)!);
      const kit = () => kitOfRider({ slot: r.slot, name: r.name, sport, outfit: r.outfit }, close);
      // Le modèle mis de côté ne vaut que pour ce sport, ce personnage et cette allure.
      if (s?.parked) {
        if (s.sport !== sport || s.figure !== figure || !sameLook(s.parked.worn, r)) {
          s.parked.body.dispose();
          s.parked = undefined;
        } else s.parked.worn.outfit = r.outfit; // le même contenu : la prochaine image n'a plus rien à comparer
      }
      const previous = s && (s.sport !== sport || s.light !== light) ? s : undefined;
      if (!s || previous) {
        // Au retour au modèle complet, celui qu'on a mis de côté ; en s'éloignant, on met de côté celui qui porte un dessin.
        let dressed: Dressed | undefined = previous?.parked;
        let parked: Shown['parked'];
        if (previous) {
          this.group.remove(previous.body.group);
          const aside = light && previous.sport === sport && previous.figure === figure && !!previous.body.material.worn.logo && sameLook(previous.worn, r);
          if (aside) parked = { body: previous.body, worn: previous.worn, since: ++this.parkings };
          else previous.body.dispose();
        }
        dressed ??= {
          body: model ? new Rider(model, kit(), this.prepare) : new Runner(avatar, kit(), this.prepare),
          worn: { outfit: r.outfit, name: r.name, prints: close },
        };
        const { body } = dressed;
        body.castShadows(this.shadows);
        // Le pédalage ou la foulée continuent d'un modèle à l'autre.
        if (body instanceof Rider && previous?.body instanceof Rider) body.setCrank(previous.body.crankAngle);
        if (body instanceof Runner && previous?.body instanceof Runner) body.resume(previous.body);
        s = { ...dressed, parked, sport, figure, bike, heading: previous?.heading ?? r.point.heading, cornerLean: previous?.cornerLean ?? new CornerLean(), ready: !!previous, light, close, gait: previous?.gait ?? 'stand' };
        this.shown.set(r.slot, s);
        this.group.add(body.group);
        if (parked) this.trimParked();
      } else if (s.figure !== figure) {
        // Il a changé de personnage : le nouveau modèle remplace l'ancien sur place.
        s.body.setAvatar(avatar);
        s.figure = figure;
      }
      // L'autre vélo se monte sur place (rien à faire si c'est déjà lui).
      if (s.body instanceof Rider) s.body.setBike(model!.bike);
      s.bike = bike;
      s.close = close;
      // Loin, l'écusson et la combinaison sont cachés, pas retirés : les refaire à chaque retour figerait l'image.
      if (sameLook(s.worn, r) && (s.worn.prints || !close)) s.worn.outfit = r.outfit;
      else {
        s.worn = { outfit: r.outfit, name: r.name, prints: close };
        if (s.body instanceof Rider) s.body.dress(kit());
        else s.body.material.paint(kit());
      }
      s.body.showPrints(close);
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
        const steer = steerOf(parked ? 0 : (driftOf?.(r.slot) ?? 0), r.speedMs);
        const lean = s.cornerLean.step(s.heading, parked || !r.riding || surf.bank ? 0 : r.speedMs, dtS);
        poseOnRoad(s.body.group, { x, y: y + 0.04, z }, s.heading, rise, surf.bank, { ...steer, leanRad: steer.leanRad + lean });
        // Des autres, on ne connaît pas la route à venir : la tête suit leur inclinaison.
        s.body.gaze.step(1.5 * lean, lean, dtS);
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
  state(): { slot: number; sport: LookSport; prints: boolean; light: boolean; wearer: string; jersey?: number }[] {
    return [...this.shown].map(([slot, s]) => {
      const { wearer, jersey } = s.body.material.worn;
      return { slot, sport: s.sport, prints: s.body.printVisible, light: s.light, wearer: wearer ?? '', ...(jersey?.color !== undefined && { jersey: jersey.color as number }) };
    });
  }

  /** Libère les modèles mis de côté les plus anciens, au-delà de `MAX_PARKED`. */
  private trimParked(): void {
    const held = [...this.shown.values()].filter((s) => s.parked).sort((a, b) => a.parked!.since - b.parked!.since);
    for (const s of held.slice(0, -MAX_PARKED)) {
      s.parked!.body.dispose();
      s.parked = undefined;
    }
  }

  private release(s: Shown): void {
    s.body.dispose();
    s.parked?.body.dispose();
  }

  private remove(slot: number, s: Shown): void {
    this.group.remove(s.body.group);
    this.release(s);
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
      this.tmp.applyMatrix4(camera.projectionMatrix);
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
    this.disposed = true;
    for (const s of this.shown.values()) this.release(s);
    for (const sample of this.rehearsed.splice(0)) sample.dispose();
    this.shown.clear();
    this.group.clear();
  }
}
