import * as THREE from 'three/webgpu';
import { VISITOR_PLACES } from '../../domain/garage/layout';
import { BIKE_NODE } from '../core/asset-contract';
import type { RiderAssets } from '../core/assets';
import { unveilBikeOptions } from '../core/bike-options';
import { mergeStatic } from '../core/merge-static';
import type { Kit } from '../core/region-material';
import { bikeBuildOf, type BikeBuild } from '../../domain/progress/wardrobe/bike-model';
import type { LookSport } from '../../domain/progress/wardrobe/look';
import type { Wardrobe } from '../../domain/progress/wardrobe/saved';
import { paintsOf } from '../../domain/progress/wardrobe/wardrobe';
import { preloadLogo, type Prepare } from '../riders/chest-logo';
import { kitOfRider } from '../riders/rider-kit';
import { Runner } from '../riders/runner';
import { Rider } from '../riders/rider';
import { tint, veilMaterial } from './garage-veil';

/** Un ami à dessiner dehors. */
export interface OutsideFriend {
  slot: number;
  /** En sortie à vélo. */
  riding: boolean;
  name?: string;
  sport?: LookSport;
  outfit?: Wardrobe['outfit'];
  /** En train de courir. */
  running?: boolean;
}

/** Les amis sont tournés de trois quarts vers la porte, en rad. */
const YAW = -0.45;

/**
 * Au départ, les amis laissent la place : ils sortent du cadre par les côtés, derrière les montants de la porte, avant que
 * le personnage n'y arrive. Durée, distance (en s et en m), temps pour pivoter, et leur cadence.
 */
const EXIT_S = 1.6;
const EXIT_M = 4.5;
const TURN_S = 0.35;
const EXIT_CADENCE_RPM = 85;
const EXIT_STEPS_SPM = 170;
/** La foulée figée derrière la porte : sa vitesse choisit son allure ; une seconde sans cadence la pose d'un coup, en m/s. */
const STRIDE_MS = 3;
const POSE_S = 1;
/** Une tenue vide toujours la même : on ne repeint pas pour rien. */
const BARE: Wardrobe['outfit'] = {};
/** À droite de cette abscisse, un ami part à droite ; sinon à gauche (le personnage sort en x = 1,875). */
const EXIT_SPLIT_X = 2.2;

/** Ce que le dehors demande à un cycliste (`riders/rider.ts`). */
export interface OutsideRider {
  group: THREE.Group;
  material: { paint(kit: Kit): void };
  /** La tenue et, avec elle, les options du vélo ; sans elle, on peint. */
  dress?(kit: Kit): void;
  /** Change de vélo (route, triathlon). */
  setBike?(bike: THREE.Group): void;
  animate(dtS: number, cadenceRpm: number, speedMs: number, standing?: boolean, grounded?: number): void;
  dispose?(): void;
}

/** Ce que le dehors demande à un coureur à pied (`riders/runner.ts`). */
export interface OutsideRunner {
  group: THREE.Group;
  material: { paint(kit: Kit): void };
  animate(dtS: number, cadenceSpm: number, gait: 'stand' | 'walk' | 'run', speedMs: number): void;
  dispose?(): void;
}

/** Ce qui occupe une place : son cycliste, et son coureur à pied quand son modèle est là. */
interface Place {
  root: THREE.Group;
  rider?: OutsideRider;
  runner?: OutsideRunner;
  /** Ce qui est peint sur chacun. */
  painted: Map<OutsideRider | OutsideRunner, string>;
}

/** Dehors, derrière le mur : leur ombre ne tombe sur rien, la calculer doublait leur prix. */
const noShadow = (group: THREE.Object3D) => group.traverse((o) => (o.castShadow = o.receiveShadow = false));

/** Le ciel et la pelouse, et le blanc chaud du calque de départ vers lequel la lumière du dehors tend. */
const SKY = new THREE.Color(0x7fc0ec);
const LAWN = new THREE.Color(0x86bd58);
export const WARM_WHITE = new THREE.Color(0xfff6e8);
/** Part du blanc que prend la pelouse quand le ciel est tout blanc. */
const LAWN_GLOW = 0.45;
/** Opacité de la brume claire à l'horizon. */
const HAZE = 0.7;

/** La route, de la porte vers le col : le milieu de la chaussée, et sa largeur. */
const ROAD: readonly (readonly [x: number, z: number, width: number])[] = [
  [1.6, -2, 1.7],
  [1.25, -3, 1.55],
  [0.9, -4, 1.45],
  [0.95, -5, 1.35],
  [1.45, -6, 1.3],
  [2.2, -7, 1.2],
  [2.65, -8.2, 1.1],
  [2.45, -9.5, 1],
  [1.85, -10.8, 0.9],
  [1.6, -12.2, 0.8],
];

/** L'abscisse de la place d'un ami. */
const homeX = (i: number) => (VISITOR_PLACES[i]!.min[0] + VISITOR_PLACES[i]!.max[0]) / 2;

/**
 * La route en un seul maillage indexé : posés les uns sur les autres, la chaussée et ses lignes scintillaient. Chaque
 * tronçon porte ses bandes côte à côte (bord blanc, bitume, axe en pointillés).
 */
function road(): THREE.Mesh {
  const asphalt = new THREE.Color(0x474e60);
  const paint = new THREE.Color(0xf2efe6);
  const positions: number[] = [];
  const colors: number[] = [];
  const index: number[] = [];
  const quad = (corners: readonly (readonly [number, number])[], color: THREE.Color) => {
    const at = positions.length / 3;
    for (const [x, z] of corners) {
      positions.push(x, 0.004, z);
      colors.push(color.r, color.g, color.b);
    }
    index.push(at, at + 1, at + 2, at + 2, at + 1, at + 3);
  };
  const line = new THREE.CatmullRomCurve3(ROAD.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  const steps = 36;
  const widthAt = (t: number) => {
    const k = Math.min(ROAD.length - 2, Math.floor(t * (ROAD.length - 1)));
    const f = t * (ROAD.length - 1) - k;
    return ROAD[k]![2] + (ROAD[k + 1]![2] - ROAD[k]![2]) * f;
  };
  /** Les deux points d'une bande à l'abscisse `t`, aux décalages `a` et `b` (en m) du milieu. */
  const across = (t: number, a: number, b: number) => {
    const p = line.getPoint(t);
    const d = line.getTangent(t);
    return [a, b].map((o) => [p.x - d.z * o, p.z + d.x * o] as const);
  };
  for (let i = 0; i < steps; i++) {
    const [t0, t1] = [i / steps, (i + 1) / steps];
    const band = (from: (w: number) => number, to: (w: number) => number, color: THREE.Color) => {
      const [w0, w1] = [widthAt(t0), widthAt(t1)];
      quad([...across(t0, from(w0), to(w0)), ...across(t1, from(w1), to(w1))], color);
    };
    const middle = i % 2 ? asphalt : paint;
    band((w) => -w / 2, (w) => -w / 2 + 0.07, paint);
    band((w) => -w / 2 + 0.07, () => -0.03, asphalt);
    band(() => -0.03, () => 0.03, middle);
    band(() => 0.03, (w) => w / 2 - 0.07, asphalt);
    band((w) => w / 2 - 0.07, (w) => w / 2, paint);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(index);
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
}

/** Le décor fixe : montagnes enneigées, collines, arbres à facettes, nuages. */
function scenery(): THREE.Group {
  const g = new THREE.Group();
  const materials = new Map<number, THREE.MeshStandardMaterial>();
  const mat = (color: number) => {
    let m = materials.get(color);
    if (!m) materials.set(color, (m = new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, flatShading: true })));
    return m;
  };
  const add = (geometry: THREE.BufferGeometry, color: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geometry, mat(color));
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  // Les montagnes et leur calotte de neige : un petit cône posé sur la pointe, à peine plus large que la pente.
  for (const [x, z, r, h, turn] of [[4.3, -14, 3.8, 3.4, 0.4], [-0.9, -15, 3, 2.5, 1.1], [8, -14.5, 3.2, 3, 0.2]] as const) {
    add(new THREE.ConeGeometry(r, h, 6), 0x8ea3ba, x, h / 2, z).rotation.y = turn;
    add(new THREE.ConeGeometry(r * 0.29, h * 0.28, 6), 0xf4f7fa, x, h * 0.87, z).rotation.y = turn;
  }
  for (const [x, z, r, h, color] of [[-0.2, -10.5, 2.4, 1.5, 0x5e9a3c], [5, -10, 2.3, 1.8, 0x6aa843], [2.6, -12.8, 2.2, 1.1, 0x4f8a38], [8, -9, 2.4, 1.6, 0x5e9a3c]] as const) {
    add(new THREE.ConeGeometry(r, h, 7), color, x, h / 2, z).rotation.y = x;
  }
  // Les arbres : un tronc et une boule à facettes.
  for (const [x, z, r, y, color] of [
    [3.75, -5.4, 0.72, 1.4, 0x4f8f2e],
    [3.0, -8.2, 0.4, 0.95, 0xd9481c],
    [0.15, -4.4, 0.34, 0.9, 0xe8861f],
    [-0.35, -6.4, 0.55, 1.1, 0x5e9a48],
    [4.9, -7.4, 0.6, 1.25, 0xe8a81f],
    [0.55, -8.6, 0.42, 0.9, 0x4f8f2e],
  ] as const) {
    add(new THREE.CylinderGeometry(r * 0.12, r * 0.16, y, 6), 0x6b4a2b, x, y / 2, z);
    add(new THREE.IcosahedronGeometry(r, 0), color, x, y, z).rotation.y = x * 2;
  }
  for (const [x, y, z, s] of [[0.4, 3.6, -13.5, 0.55], [1.1, 3.7, -13.5, 0.4], [5.8, 4.4, -13, 0.6], [6.5, 4.3, -13, 0.42], [-2.2, 4.1, -12, 0.5]] as const) {
    add(new THREE.IcosahedronGeometry(s, 0), 0xffffff, x, y, z).scale.set(1.5, 0.6, 0.6);
  }
  mergeStatic(g);
  return g;
}

/** La brume claire à l'horizon : un voile blanc, opaque en bas, nul en haut. */
function haze(): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  const g = new THREE.PlaneGeometry(34, 5);
  // Les deux sommets du haut s'effacent.
  tint(g, 0xffffff, (i) => (i < 2 ? 0 : 1));
  const m = new THREE.Mesh(g, veilMaterial(HAZE));
  m.position.set(2, 2.5, -15.9);
  return m;
}

/**
 * Le dehors, derrière la porte du garage (docs/design/accueil-garage.md) : une route qui part vers le col, des arbres à
 * facettes, des montagnes, et mes amis sur la route avec leur vélo. Rien n'y bouge au repos : un ami qui pédalait
 * sur place rappelait le home trainer, et faisait dessiner le garage en continu. Au départ, ils laissent la place.
 *
 * Un cycliste par place attend, caché : le créer à l'arrivée d'un ami compilait ses matières sous les yeux du coureur
 * (0,25 à 1,7 s figées). Son modèle arrive après la première image du garage (`setRiders`).
 */
export class GarageOutside {
  readonly group = new THREE.Group();
  /** Le ciel vu par la porte, et la pelouse : surexposés pendant le départ (`setGlow`). */
  readonly sky: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly lawn: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly haze = haze();
  /** Le décor peint (ciel, pelouse, route, montagnes), effacé quand le vrai monde est derrière la porte. */
  private readonly decor = new THREE.Group();
  private readonly places: Place[];
  /** Les corps d'essai, compilés d'avance et jamais montrés : libérés, le moteur oublierait leurs programmes. */
  private readonly rehearsed: (OutsideRider | OutsideRunner)[] = [];
  /** Le modèle des amis, une fois donné, et le vélo de triathlon arrivé avant lui. */
  private avatar?: THREE.Group;
  private readonly waitingBikes: (() => void)[] = [];
  private disposed = false;
  private friends: readonly OutsideFriend[] = [];
  /** Où en est leur sortie, de 0 (à leur place) à `EXIT_S` (partis). */
  private exit = 0;
  private leaving = false;

  /** `prepare` : compile l'écusson ou la combinaison d'un ami avant qu'ils paraissent ; sans lui, tout est fait d'un bloc. */
  constructor(
    private readonly makeRider: (assets: RiderAssets, prepare?: Prepare) => OutsideRider = (assets, prepare) => new Rider(assets, undefined, prepare),
    private readonly makeRunner: (avatar: THREE.Group, prepare?: Prepare) => OutsideRunner = (avatar, prepare) => new Runner(avatar, undefined, prepare),
    private readonly prepare?: Prepare,
  ) {
    this.sky = new THREE.Mesh(new THREE.PlaneGeometry(34, 14), new THREE.MeshBasicMaterial({ color: SKY }));
    this.sky.position.set(2, 6, -16);
    this.lawn = new THREE.Mesh(new THREE.PlaneGeometry(34, 14), new THREE.MeshBasicMaterial({ color: LAWN }));
    this.lawn.rotation.x = -Math.PI / 2;
    this.lawn.position.set(2, -0.001, -9);
    this.decor.add(this.sky, this.haze, this.lawn, road(), scenery());
    this.group.add(this.decor);
    this.places = VISITOR_PLACES.map((b, i) => {
      const root = new THREE.Group();
      root.position.set(homeX(i), 0, (b.min[2] + b.max[2]) / 2);
      root.rotation.y = YAW;
      this.group.add(root);
      return { root, painted: new Map() } as Place;
    });
    this.group.visible = false;
  }

  /** Le décor peint ; les amis restent. */
  setDecor(on: boolean): void {
    this.decor.visible = on;
  }

  /** Le modèle des amis est là : leurs places reçoivent leur cycliste. */
  setRiders(assets: RiderAssets): void {
    this.roadBike = assets.bike;
    this.avatar = assets.avatar;
    for (const p of this.places) {
      const rider = (p.rider = this.makeRider(assets, this.prepare));
      rider.group.getObjectByName(BIKE_NODE.rearWheel)!.visible = true;
      noShadow(rider.group);
      p.root.add(rider.group);
    }
    this.setFriends(this.friends);
    for (const resume of this.waitingBikes.splice(0)) resume();
  }

  /** Une monture autre que la route est là (chargée au premier ami qui l'a choisie) : ses porteurs la montent une fois compilée. */
  setKitBike(build: BikeBuild, bike: THREE.Group): Promise<void> {
    const avatar = this.avatar;
    // Elle se compile avec le modèle des amis (`setRiders`) : la réponse, échec compris, attend jusque-là.
    if (this.prepare && !avatar) return new Promise((done, failed) => this.waitingBikes.push(() => void this.setKitBike(build, bike).then(done, failed)));
    const sample = () => {
      const rider = this.makeRider({ bike, avatar: avatar! });
      unveilBikeOptions(rider.group);
      rider.group.getObjectByName(BIKE_NODE.rearWheel)!.visible = true;
      return rider;
    };
    return this.compiled(sample, () => {
      this.kitBikes.set(build, bike);
      this.setFriends(this.friends);
    });
  }

  /** Le modèle à pied est là (chargé au premier ami qui court) : ses places reçoivent leur coureur, une fois compilé. */
  setRunners(avatar: THREE.Group): Promise<void> {
    return this.compiled(
      () => this.makeRunner(avatar),
      () => {
        for (const p of this.places) {
          const runner = (p.runner = this.makeRunner(avatar, this.prepare));
          noShadow(runner.group);
          p.root.add(runner.group);
        }
        this.setFriends(this.friends);
      },
    );
  }

  /**
   * Compile un corps d'essai, sans ombre comme les amis (le programme en dépend), puis `install`. Sans préparation, ou
   * détruit entre-temps : tout de suite, ou pas du tout.
   */
  private async compiled(makeSample: () => OutsideRider | OutsideRunner, install: () => void): Promise<void> {
    if (!this.prepare) return install();
    const sample = makeSample(); // un modèle incomplet échoue ici : la promesse le dit, l'appelant réessaie
    this.rehearsed.push(sample);
    noShadow(sample.group);
    await this.prepare(sample.group).catch((e: unknown) => console.warn('garage : préparation d’un ami impossible', e)); // il compilera à sa première image
    if (!this.disposed) install();
  }

  /** Libère les coureurs et leurs dessins, et arrête les combinaisons en construction : le garage est détruit. */
  dispose(): void {
    this.disposed = true;
    for (const sample of this.rehearsed.splice(0)) sample.dispose?.();
    for (const p of this.places) {
      p.rider?.dispose?.();
      p.runner?.dispose?.();
    }
  }

  /** Le dehors vu par la porte, de son jour (0) vers le blanc chaud du calque de départ (1) ; les amis ne changent pas. */
  setGlow(k: number): void {
    const g = Math.min(1, Math.max(0, k));
    this.sky.material.color.lerpColors(SKY, WARM_WHITE, g);
    this.lawn.material.color.lerpColors(LAWN, WARM_WHITE, g * LAWN_GLOW);
    this.haze.material.opacity = HAZE * (1 - g);
  }

  /** Avance leur sortie (`leaving`) ou leur retour de `dtS`. */
  step(leaving: boolean, dtS: number): void {
    this.leaving = leaving;
    const target = leaving ? EXIT_S : 0;
    if (this.exit === target) return;
    this.exit = leaving ? Math.min(target, this.exit + dtS) : Math.max(target, this.exit - dtS);
    const k = this.exit / EXIT_S;
    const speed = (2 * EXIT_M * k) / EXIT_S;
    this.places.forEach((p, i) => {
      const home = homeX(i);
      const side = home > EXIT_SPLIT_X ? 1 : -1;
      p.root.position.x = home + side * EXIT_M * k * k;
      // Le nez vers où il roule : au retour, vers sa place.
      const heading = (leaving ? side : -side) * (Math.PI / 2);
      p.root.rotation.y = YAW + (heading - YAW) * Math.min(1, this.exit / TURN_S);
      p.root.visible = k < 1;
      if (this.exit > 0) {
        p.rider?.animate(dtS, EXIT_CADENCE_RPM, speed, false, 0);
        p.runner?.animate(dtS, EXIT_STEPS_SPM, 'run', speed);
      } else this.pose(p, this.friends[i]);
    });
  }

  /** Ils partent ou reviennent. */
  get moving(): boolean {
    return this.exit !== (this.leaving ? EXIT_S : 0);
  }

  /** Ils ne sont plus à leur place : leurs noms ne s'y affichent pas. */
  get away(): boolean {
    return this.exit > 0;
  }

  private roadBike?: THREE.Group;
  private readonly kitBikes = new Map<BikeBuild, THREE.Group>();

  /** Se tient quand les écussons et combinaisons des amis montrés sont chargés (le dehors est alors à redessiner). */
  prints: Promise<unknown> = Promise.resolve();

  /**
   * Qui occupe les places, dans l'ordre, chacun dans sa tenue : à vélo, en selle s'il roule et un pied à terre sinon ; à
   * pied, en foulée s'il court et debout sinon.
   */
  setFriends(friends: readonly OutsideFriend[]): void {
    this.friends = friends;
    const prints: Promise<unknown>[] = [];
    this.places.forEach((p, k) => {
      const f = friends[k];
      const body = f?.sport === 'run' && p.runner ? p.runner : p.rider;
      for (const one of [p.rider, p.runner]) if (one) one.group.visible = !!f && one === body;
      if (!f || !body) return;
      const sport = body === p.runner ? 'run' : 'bike';
      const outfit = f.outfit ?? BARE;
      const own = sport === 'bike' ? this.kitBikes.get(bikeBuildOf(paintsOf(outfit))) : undefined;
      const kitBike = own ?? this.roadBike;
      const worn = JSON.stringify([f.slot, f.name, outfit, !!own]);
      if (p.painted.get(body) !== worn) {
        p.painted.set(body, worn);
        const kit = kitOfRider({ slot: f.slot, name: f.name ?? '', sport, outfit }, true);
        const rider = body === p.rider ? p.rider : undefined;
        if (rider?.dress) rider.dress(kit);
        else body.material.paint(kit);
        if (rider && kitBike && rider.setBike) {
          rider.setBike(kitBike);
          rider.group.getObjectByName(BIKE_NODE.rearWheel)!.visible = true;
          noShadow(rider.group);
        }
        if (kit.logo) prints.push(preloadLogo(kit.logo));
      }
      this.pose(p, f);
    });
    this.prints = Promise.all(prints);
  }

  /** Qui se voit à chaque place, et sous quelle forme (scénarios de bout en bout). */
  state(): { slot: number; shown: LookSport }[] {
    return this.places.flatMap((p, k) => {
      const f = this.friends[k];
      return f && p.rider ? [{ slot: f.slot, shown: p.runner?.group.visible ? ('run' as const) : ('bike' as const) }] : [];
    });
  }

  /** La pose au repos de celui qui occupe la place. */
  private pose(p: Place, f: OutsideFriend | undefined): void {
    p.rider?.animate(0, 0, 0, false, f?.riding ? 0 : 1);
    p.runner?.animate(POSE_S, 0, f?.running ? 'run' : 'stand', f?.running ? STRIDE_MS : 0);
  }
}
