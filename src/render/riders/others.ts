import * as THREE from 'three/webgpu';
import type { RemoteRiderView } from '../../infra/net/world-client';
import type { RiderAssets } from '../core/assets';
import { Rider } from './rider';
import { lightRiderAssets } from './light-assets';
import type { Prepare } from './chest-logo';
import { kitOfRider } from './rider-kit';
import { declutter, laneOf } from './others-model';
import { forwardOf, sideOf, type WorldLayout } from '../world/world-layout';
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

/** Nom d'un coureur et sa place à l'écran, pour le HUD (pixels CSS du canevas). */
export interface RiderTag {
  slot: number;
  name: string;
  x: number;
  y: number;
  /** Distance au joueur, en m. */
  distanceM: number;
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
}

/** Le coureur 3D d'un ami et ce qu'on a peint dessus. */
interface Dressed {
  rider: Rider;
  /** L'allure peinte (sport, tenue, nom) : on ne repeint que quand elle change. */
  look: string;
  /** Peinte avec son écusson ou sa combinaison : sinon ils restent à faire quand il se rapproche. */
  printed: boolean;
}

interface Shown extends Dressed {
  /** Le modèle complet, habillé d'un dessin, mis de côté le temps qu'il est au modèle allégé : à son retour, rien à refaire. */
  parked?: Dressed;
  figure: Figure;
  heading: number;
  ready: boolean;
  light: boolean;
  /** Parmi les plus proches : complet, et le reste tant qu'il ne recule pas au-delà de `KEEP_DETAIL`. */
  close: boolean;
}

/**
 * Les autres coureurs dans la scène : un `Rider` par coureur proche, créé à l'arrivée, retiré au départ ou quand il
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
  private readonly lightModels = new Map<Figure, RiderAssets>();
  private readonly lightening = new Set<Figure>();

  /**
   * `loadAssets` : charge le modèle d'un autre personnage à la première coureuse ; sans lui, tous ont celui d'origine.
   * `prepare` : compile un dessin neuf avant qu'il paraisse ; sans lui, il paraît aussitôt.
   */
  constructor(
    assets: RiderAssets,
    private readonly layout: WorldLayout,
    private readonly laneM: number,
    private readonly loadAssets?: (figure: Figure) => Promise<RiderAssets>,
    private readonly lighten: (full: RiderAssets) => Promise<RiderAssets> = lightRiderAssets,
    private readonly prepare?: Prepare,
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
   * Le modèle allégé de `figure`, calculé à sa première rencontre (rouler seul ne coûte rien) ; en attendant, ou s'il
   * échoue, ses coureurs sont complets.
   */
  private prepareLight(figure: Figure, full: RiderAssets): void {
    if (this.lightening.has(figure)) return;
    this.lightening.add(figure);
    void this.lighten(full).then(
      (light) => this.lightModels.set(figure, light),
      () => {},
    );
  }

  /** Nombre de coureurs actuellement dans la scène. */
  get count(): number {
    return this.shown.size;
  }

  /** Pose les coureurs de `riders` autour du joueur en `self` ; renvoie les plus proches, ceux qui sont dessinés. */
  place(dtS: number, riders: readonly RemoteRiderView[], self: THREE.Vector3, lanes?: ReadonlyMap<number, number>, keepSlot?: number): PlacedRider[] {
    const near: { r: RemoteRiderView; dist: number }[] = [];
    for (const r of riders) {
      const dist = Math.hypot(r.point.x - self.x, r.point.z - self.z);
      if (dist <= SHOW_WITHIN_M) near.push({ r, dist });
    }
    near.sort((a, b) => a.dist - b.dist);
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
      const full = this.modelOf(r.figure);
      if (full) this.prepareLight(r.figure, full);
      // Un nouveau personnage ne paraît qu'une fois son modèle chargé ; d'ici là, le coureur garde l'ancien, ou attend.
      const figure = full ? r.figure : s?.figure;
      if (!figure) continue;
      const close: boolean = rank < FULL_DETAIL || (!!s?.close && rank < KEEP_DETAIL);
      const light = !close && this.lightModels.has(figure);
      const model = (light ? this.lightModels.get(figure) : this.models.get(figure))!;
      const look = JSON.stringify([r.sport, r.outfit, r.name]);
      // Le modèle mis de côté ne vaut que pour ce personnage et cette allure.
      if (s?.parked && (s.figure !== figure || s.parked.look !== look)) {
        s.parked.rider.dispose();
        s.parked = undefined;
      }
      const previous = s && s.light !== light ? s : undefined;
      if (!s || previous) {
        // Au retour au modèle complet, celui qu'on a mis de côté ; au départ, on met de côté celui qui porte un dessin.
        let body = previous?.parked;
        let parked: Dressed | undefined;
        if (previous) {
          this.group.remove(previous.rider.group);
          const keep = light && !!previous.rider.material.worn.logo && previous.look === look && previous.figure === figure;
          if (keep) parked = { rider: previous.rider, look: previous.look, printed: previous.printed };
          else previous.rider.dispose();
        }
        body ??= { rider: new Rider(model, kitOfRider(r, close), this.prepare), look, printed: close };
        if (previous) body.rider.setCrank(previous.rider.crankAngle); // le pédalage continue
        s = { ...body, parked, figure, heading: previous?.heading ?? r.point.heading, ready: !!previous, light, close };
        this.shown.set(r.slot, s);
        this.group.add(s.rider.group);
      } else if (s.figure !== figure) {
        // Il a changé de personnage : le nouveau modèle remplace l'ancien sur place.
        s.rider.setAvatar(model.avatar);
        s.figure = figure;
      }
      if (s.look !== look || (close && !s.printed)) {
        s.rider.material.paint(kitOfRider(r, close));
        s.look = look;
        s.printed = close;
      }
      s.rider.showPrints(close);
      s.close = close;
      s.heading = s.ready ? s.heading + wrapPi(r.point.heading - s.heading) * (1 - Math.exp(-dtS * HEADING_RATE)) : r.point.heading;
      s.ready = true;

      const f = forwardOf(s.heading);
      const side = sideOf(s.heading);
      const lane = lanes?.get(r.slot) ?? laneOf(r.slot, this.laneM);
      const x = r.point.x + side.x * lane;
      const z = r.point.z + side.z * lane;
      // Piste de vélodrome : plus haut sur le béton relevé, penché avec le dévers.
      const surf = this.layout.surfaceAt(x, z, this.surf);
      const ground = this.layout.roadY(r.point.edgeId, r.point.y, r.point.x, r.point.z);
      const y = ground + surf.lift;
      const rise = this.layout.roadY(r.point.edgeId, r.point.y + (2 * r.gradePct) / 100, r.point.x, r.point.z) - ground; // montée sur 2 m, relief exagéré compris
      s.rider.group.position.set(x, y + 0.04, z);
      s.rider.group.lookAt(x + f.x * 2, y + 0.04 + rise, z + f.z * 2);
      if (surf.bank) s.rider.group.rotateZ(-surf.bank);
      s.rider.animate(dtS, r.riding ? r.cadenceRpm : 0, r.speedMs);
      placed.push({ slot: r.slot, name: r.name, x, y, z, distanceM: dist });
    }
    return placed;
  }

  /** La tête du coureur `slot`, dans le monde ; `undefined` s'il n'est pas dessiné. */
  headOf(slot: number, out: THREE.Vector3): THREE.Vector3 | undefined {
    return this.shown.get(slot)?.rider.group.getObjectByName('head')?.getWorldPosition(out);
  }

  private release(s: Shown): void {
    s.rider.dispose();
    s.parked?.rider.dispose();
  }

  private remove(slot: number, s: Shown): void {
    this.group.remove(s.rider.group);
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
      };
      if (lead) tags.unshift({ ...tag, leader: true });
      else tags.push(tag);
    }
    return declutter(tags); // `placed` va du plus proche au plus loin : le proche garde son nom
  }

  dispose() {
    for (const s of this.shown.values()) this.release(s);
    this.shown.clear();
    this.group.clear();
  }
}
