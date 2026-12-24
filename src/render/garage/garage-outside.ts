import * as THREE from 'three/webgpu';
import { VISITOR_PLACES } from '../../domain/garage/layout';
import type { BikeModel } from '../../domain/progress/wardrobe/bike-model';
import type { Look, LookSport } from '../../domain/progress/wardrobe/saved';
import type { Gait } from '../../domain/run/energetics';
import { BIKE_NODE } from '../core/asset-contract';
import type { RiderAssets } from '../core/assets';
import { bikeShown, unveilBikeOptions } from '../core/bike-options';
import { mergeStatic } from '../core/merge-static';
import type { Kit } from '../core/region-material';
import type { Prepare } from '../riders/chest-logo';
import { Rider } from '../riders/rider';
import { bikeOfRider, kitOfRider } from '../riders/rider-kit';
import { JOG_SPEED_MS } from '../riders/run-pose';
import { Runner } from '../riders/runner';
import { tint, veilMaterial } from './garage-veil';

/** Un ami à dessiner dehors. */
export interface OutsideFriend {
  slot: number;
  riding: boolean;
  name: string;
  /** Son allure : à vélo ou à pied, et les pièces de la tenue de ce sport. */
  sport: LookSport;
  outfit: Look['outfit'];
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
/** La cadence d'un ami qui sort en courant, en pas par minute. */
const EXIT_SPM = 170;
/** Au repos, assez de temps pour que le fondu d'allure du coureur soit fini d'un coup, en s. */
const SETTLE_S = 1;
/** À droite de cette abscisse, un ami part à droite ; sinon à gauche (le personnage sort en x = 1,875). */
const EXIT_SPLIT_X = 2.2;

/** Ce que le dehors demande à un corps, à vélo ou à pied. */
interface OutsideBody {
  group: THREE.Group;
  material: { paint(kit: Kit): void };
  dispose?(): void;
}

/** Ce que le dehors demande à un cycliste (`riders/rider.ts`). */
export interface OutsideRider extends OutsideBody {
  /** La tenue et, avec elle, les options du vélo. */
  dress(kit: Kit): void;
  animate(dtS: number, cadenceRpm: number, speedMs: number, standing?: boolean, grounded?: number): void;
}

/** Ce que le dehors demande à un coureur à pied (`riders/runner.ts`). */
export interface OutsideRunner extends OutsideBody {
  animate(dtS: number, cadenceSpm: number, gait: Gait, speedMs: number): void;
}

/** Une place derrière la porte : son cycliste (un par vélo), son coureur à pied, et celui qu'on montre. */
interface Place {
  root: THREE.Group;
  rider?: OutsideRider;
  /** Prêts à paraître : leur modèle chargé et leurs matières compilées. */
  tri?: OutsideRider;
  runner?: OutsideRunner;
  friend?: OutsideFriend;
  body?: OutsideRider | OutsideRunner;
}

/** Dehors, derrière le mur : une ombre ne tomberait sur rien, la calculer doublait leur prix. */
const noShadow = (group: THREE.Group) => group.traverse((o) => (o.castShadow = o.receiveShadow = false));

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
 * (0,25 à 1,7 s figées). Son modèle arrive après la première image du garage (`setRiders`). Le coureur à pied, lui,
 * n'arrive qu'au premier ami qui court (`setRunners`), le vélo de triathlon qu'au premier qui le monte (`setTriBike`) ;
 * ni l'un ni l'autre ne paraît avant d'être compilé.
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
  /** Les corps créés, ceux encore en compilation compris : `dispose` doit les libérer aussi. */
  private readonly bodies: OutsideBody[] = [];
  private disposed = false;
  /** Le coureur à pied ne s'est pas chargé : les amis à pied paraissent à vélo. */
  private noRunner = false;
  /** Le vélo de triathlon ne s'est pas chargé : ses porteurs restent sur celui de route. */
  private noTri = false;
  /** Les modèles des amis, une fois donnés. */
  private assets?: RiderAssets;
  /** Ce qui est peint sur chaque corps : on ne repeint que si l'ami, son nom, son sport ou sa tenue change. */
  private readonly painted = new WeakMap<OutsideBody, string>();
  private friends: readonly OutsideFriend[] = [];
  /** Où en est leur sortie, de 0 (à leur place) à `EXIT_S` (partis). */
  private exit = 0;
  private leaving = false;

  /** `prepare` : compile un coureur ou un dessin neuf avant qu'il paraisse ; sans lui, il paraît aussitôt. */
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
      return { root } as Place;
    });
    this.group.visible = false;
  }

  /** Le décor peint ; les amis restent. */
  setDecor(on: boolean): void {
    this.decor.visible = on;
  }

  /** Le modèle des amis est là : leurs places reçoivent leur cycliste. */
  setRiders(assets: RiderAssets): void {
    this.assets = assets;
    for (const p of this.places) p.rider = this.seat(p, assets);
    this.setFriends(this.friends);
  }

  /** Un cycliste à la place `p` : vélo entier, sans ombre. */
  private seat(p: Place, assets: RiderAssets): OutsideRider {
    const rider = this.makeRider(assets, this.prepare);
    this.bodies.push(rider);
    rider.group.getObjectByName(BIKE_NODE.rearWheel)!.visible = true;
    noShadow(rider.group);
    p.root.add(rider.group);
    return rider;
  }

  /**
   * Le vélo de triathlon est là : un cycliste de plus par place, caché le temps de compiler ses matières. `null` : il ne se
   * charge pas, ses porteurs restent sur le vélo de route.
   */
  setTriBike(bike: THREE.Group | null): void {
    if (this.disposed) return;
    if (!bike || !this.assets) {
      this.noTri = true;
      this.setFriends(this.friends);
      return;
    }
    const avatar = this.assets.avatar;
    const riders = this.places.map((p) => {
      const rider = this.seat(p, { bike, avatar });
      unveilBikeOptions(rider.group); // leurs programmes aussi se préparent ; la tenue retrie avant de le montrer
      rider.group.visible = false;
      return rider;
    });
    this.whenCompiled(riders, () => this.places.forEach((p, k) => (p.tri = riders[k]!)));
  }

  /**
   * Le modèle du coureur à pied est là : un coureur par place, caché le temps de compiler ses matières. `null` : il ne se
   * charge pas, les amis à pied paraissent à vélo.
   */
  setRunners(avatar: THREE.Group | null): void {
    if (this.disposed) return;
    if (!avatar) {
      this.noRunner = true;
      this.setFriends(this.friends);
      return;
    }
    const runners = this.places.map((p) => {
      const runner = this.makeRunner(avatar, this.prepare);
      this.bodies.push(runner);
      runner.group.visible = false;
      noShadow(runner.group);
      p.root.add(runner.group);
      return runner;
    });
    this.whenCompiled(runners, () => this.places.forEach((p, k) => (p.runner = runners[k]!)));
  }

  /** Des corps neufs, cachés : `install` ne les donne aux places qu'une fois leurs matières compilées. */
  private whenCompiled(bodies: readonly OutsideBody[], install: () => void): void {
    const ready = () => {
      if (this.disposed) return; // détruit pendant la compilation : rien à peindre
      install();
      this.setFriends(this.friends);
    };
    const prepare = this.prepare;
    if (!prepare) return ready();
    void Promise.all(bodies.map((b) => prepare(b.group)))
      .catch((e: unknown) => console.warn('garage : préparation d’un ami impossible', e)) // il compilera à sa première image
      .then(ready);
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
      if (this.exit === 0) this.pose(p);
      else if (p.runner && p.body === p.runner) p.runner.animate(dtS, EXIT_SPM, 'run', speed);
      else this.bikeRider(p)?.animate(dtS, EXIT_CADENCE_RPM, speed, false, 0);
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

  /** Qui occupe les places, dans l'ordre : en selle ou en foulée s'il roule, à l'arrêt s'il est seulement en ligne. */
  setFriends(friends: readonly OutsideFriend[]): void {
    if (this.disposed) return;
    this.friends = friends;
    this.places.forEach((p, k) => this.occupy(p, friends[k]));
  }

  /** Ce qu'on montre, place par place, pour les scénarios de bout en bout. */
  state(): { slot: number; sport: LookSport; shown: 'bike' | 'run'; bike?: BikeModel; options?: string[] }[] {
    return this.places.flatMap((p) =>
      p.friend && p.body
        ? [{ slot: p.friend.slot, sport: p.friend.sport, shown: p.body === p.runner ? ('run' as const) : ('bike' as const), ...bikeShown(p.body.group) }]
        : [],
    );
  }

  /** Libère les écussons et les combinaisons, et arrête ceux qui se construisent : le garage est détruit. */
  dispose(): void {
    this.disposed = true;
    for (const body of this.bodies) body.dispose?.();
  }

  private occupy(p: Place, friend: OutsideFriend | undefined): void {
    if (p.friend?.slot !== friend?.slot) p.body = undefined;
    p.friend = friend;
    if (!friend) p.body = undefined;
    else {
      const running = friend.sport === 'run';
      const onTri = bikeOfRider(friend) === 'tri';
      // Le coureur ou le vélo de triathlon se charge encore : le même ami reste tel quel, un nouveau venu attend.
      if (running ? p.runner || this.noRunner : !onTri || p.tri || this.noTri) {
        p.body = running && p.runner ? p.runner : onTri && p.tri ? p.tri : p.rider;
        if (p.body) this.paint(p.body, friend, p.body === p.runner ? 'run' : 'bike');
      } else if (!running && p.body && p.body === p.rider) {
        this.paint(p.body, friend, 'bike'); // sur le vélo de route en attendant : sa nouvelle tenue s'y peint
      }
    }
    for (const body of [p.rider, p.tri, p.runner]) if (body) body.group.visible = p.body === body;
    // En route vers les côtés, `step` l'anime : le reposer casserait sa foulée.
    if (this.exit === 0) this.pose(p);
  }

  /** Ses couleurs et ses pièces, avec son nom dans le dos ; `sport` : celui du corps montré (à vélo, il a un cadre). */
  private paint(body: OutsideBody, friend: OutsideFriend, sport: LookSport): void {
    const { slot, name, outfit } = friend;
    const look = JSON.stringify([slot, name, sport, outfit]);
    if (this.painted.get(body) === look) return;
    this.painted.set(body, look);
    const kit = kitOfRider({ slot, name, sport, outfit }, true);
    // À vélo, la tenue porte aussi les roues et les bidons.
    if ('dress' in body) (body as OutsideRider).dress(kit);
    else body.material.paint(kit);
  }

  /** Le cycliste montré à cette place : sur le vélo de triathlon ou sur celui de route. */
  private bikeRider(p: Place): OutsideRider | undefined {
    return p.tri && p.body === p.tri ? p.tri : p.rider;
  }

  /** La pose fixe : en selle ou un pied à terre, en pleine foulée ou debout. */
  private pose(p: Place): void {
    const { friend, body, runner } = p;
    if (!friend || !body) return;
    if (runner && body === runner) runner.animate(SETTLE_S, 0, friend.riding ? 'run' : 'stand', friend.riding ? JOG_SPEED_MS : 0);
    else this.bikeRider(p)?.animate(0, 0, 0, false, friend.riding ? 0 : 1);
  }
}
