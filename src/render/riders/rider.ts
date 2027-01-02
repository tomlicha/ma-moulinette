import * as THREE from 'three/webgpu';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { BIKE_NODE } from '../core/asset-contract';
import type { RiderAssets } from '../core/assets';
import { showBikeOptions } from '../core/bike-options';
import { RegionMaterial, type Kit } from '../core/region-material';
import { smoothstep } from '../core/noise';
import { DANCE_BODY_LOW, DANCE_LEAN_LOW, pelvisSway, strokeVariation, swayVariation } from '../core/ride-feel';
import { ChestLogo, type Prepare } from './chest-logo';
import { groundedCrank, solveStraddlePose } from './garage-pose';
import { HelmetSwap } from './helmet-swap';
import { HeadLook } from './head-look';
import { bikeLean, footPitch, LEAN_PEAK, SKELETON, solvePose, solveTorsoAngle, SEATED, SEATED_STILL, STANDING, STANDING_STILL, type Basis, type BikeFit, type Pose, type Stance } from './rider-pose';

/** Poses précalculées par tour de pédale : 5° d'écart, interpolées entre deux échantillons. */
const SAMPLES = 72;
const TAU = Math.PI * 2;

/**
 * Table de poses d'un couple vélo et avatar : rotation locale de chaque os et position du bassin, pour chaque angle
 * échantillonné. Calculée une fois, partagée par tous les coureurs qui roulent sur ce couple ; l'animation par image
 * se réduit à une interpolation, sans calcul de cinématique inverse ni allocation.
 */
export interface PoseTable {
  quats: Float32Array;
  roots: Float32Array;
}

/** Par vélo : les deux personnages ont le même, leurs poses aussi. */
const tables = new WeakMap<THREE.Group, PoseTable>();
const stillTables = new WeakMap<THREE.Group, PoseTable>();
const standingTables = new WeakMap<THREE.Group, PoseTable>();
const standingStillTables = new WeakMap<THREE.Group, PoseTable>();
const straddleTables = new WeakMap<THREE.Group, PoseTable>();

/** Vitesse de transition entre assis et danseuse, en 1/s (environ 0,7 s, en douceur aux deux bouts). */
const STAND_RATE = 1.4;
/** Vitesse à laquelle le balancier du bassin grandit ou s'éteint, en 1/s. */
const SWAY_RATE = 1.5;
/** Coureurs créés depuis le chargement : chacun prend son décalage de balancier. */
let riders = 0;

function nodePos(root: THREE.Object3D, name: string): THREE.Vector3 {
  const node = root.getObjectByName(name);
  if (!node) throw new Error(`modèle de vélo incomplet : nœud ${name} absent`);
  root.updateMatrixWorld(true);
  return node.getWorldPosition(new THREE.Vector3()).applyMatrix4(root.matrixWorld.clone().invert());
}

/** Points d'appui lus dans le modèle de vélo (contrat de `asset-contract.ts`). */
export function readBikeFit(bike: THREE.Object3D): BikeFit {
  const bb = nodePos(bike, BIKE_NODE.crankset);
  const pedal = nodePos(bike, BIKE_NODE.pedalL);
  const aero = bike.getObjectByName(BIKE_NODE.padL)
    ? { padL: nodePos(bike, BIKE_NODE.padL), padR: nodePos(bike, BIKE_NODE.padR), gripL: nodePos(bike, BIKE_NODE.gripL), gripR: nodePos(bike, BIKE_NODE.gripR) }
    : undefined;
  return {
    ...(aero ? { aero } : {}),
    saddle: nodePos(bike, BIKE_NODE.saddle),
    hoodL: nodePos(bike, BIKE_NODE.hoodL),
    hoodR: nodePos(bike, BIKE_NODE.hoodR),
    bb,
    crankLength: Math.hypot(pedal.y - bb.y, pedal.z - bb.z),
    pedalHalfWidth: Math.abs(pedal.x - bb.x),
  };
}

function buildTable(fit: BikeFit, stance: Stance): PoseTable {
  const torso = solveTorsoAngle(fit, undefined, stance);
  return poseTable(Array.from({ length: SAMPLES }, (_, k) => solvePose(fit, (k / SAMPLES) * TAU, torso, undefined, stance)));
}

/**
 * Table de poses : pour chaque pose (échantillon), la rotation locale de chaque os et la position du bassin. Les poses
 * donnent l'orientation de chaque os dans le repère de l'avatar ; la rotation locale s'en déduit par celle du parent.
 * Sert au cycliste (une pose par angle de pédalier) comme au coureur (une par phase de foulée).
 */
export function poseTable(poses: readonly Pose[]): PoseTable {
  const n = SKELETON.length;
  const quats = new Float32Array(poses.length * n * 4);
  const roots = new Float32Array(poses.length * 3);
  const m = new THREE.Matrix4();
  const world = SKELETON.map(() => new THREE.Quaternion());
  const local = new THREE.Quaternion();
  const toQuat = (b: Basis, out: THREE.Quaternion) =>
    out.setFromRotationMatrix(m.makeBasis(new THREE.Vector3(b.x.x, b.x.y, b.x.z), new THREE.Vector3(b.y.x, b.y.y, b.y.z), new THREE.Vector3(b.z.x, b.z.y, b.z.z)));
  const index = Object.fromEntries(SKELETON.map((b, i) => [b.bone, i]));
  poses.forEach((pose, k) => {
    SKELETON.forEach((def, i) => {
      toQuat(pose.bases[def.bone], world[i]!);
      if (def.parent) local.copy(world[index[def.parent]!]!).invert().multiply(world[i]!);
      else local.copy(world[i]!);
      local.toArray(quats, (k * n + i) * 4);
    });
    const r = pose.joints.root;
    roots.set([r.x, r.y, r.z], k * 3);
  });
  return { quats, roots };
}

/**
 * Coureur : vélo et avatar à squelette, pédalage à la cadence réelle. Origine au sol sous le pédalier, l'avant
 * vers +Z. Toute la géométrie est partagée avec les autres coureurs ; seule la matière (les couleurs) est propre.
 */
export class Rider {
  readonly group = new THREE.Group();
  readonly material: RegionMaterial;
  /** Vélo et avatar : penché autour de la ligne de contact des pneus, sans toucher au placement de `group`. */
  private readonly rig = new THREE.Group();
  private crank = Math.PI / 2;
  /** Tours de pédalier bouclés : avec `crank`, ils disent quel coup de pédale est en cours. */
  private turns = 0;
  /** Où il regarde dans les virages. */
  readonly gaze = new HeadLook();
  /** Part de danseuse, 0 assis à 1 debout sur les pédales. */
  private stand = 0;
  /** Les deux tables de la danseuse, sans mouvement et à pleine ampleur, mêlées comme celles de l'assis. */
  private standTables: { still: PoseTable; full: PoseTable } | null = null;
  /** Ampleur du balancier du bassin, 0 immobile à 1 plein : entre les poses `stillTable` et `table`. */
  private sway = 0;
  private stillTable!: PoseTable;
  /** Temps de route et rang propre à ce coureur, pour les variations du balancier (`swayVariation`, `strokeVariation`). */
  private swayClock = 0;
  private readonly rank = riders++;
  private readonly swaySeed = 2.4 * this.rank;
  /** Part de pied à terre, 0 sur les pédales à 1 posé (au départ du parcours). */
  private grounded = 0;
  private straddleTable: PoseTable | null = null;
  /** Le modèle du vélo monté, et sa copie sur ce coureur : les tables de pose se rangent sous le modèle. */
  private model!: THREE.Group;
  private bike = new THREE.Group();
  private frontWheel!: THREE.Object3D;
  private rearWheel!: THREE.Object3D;
  private crankset!: THREE.Object3D;
  private pedalL!: THREE.Object3D;
  private pedalR!: THREE.Object3D;
  private bones: THREE.Object3D[] = [];
  private avatar = new THREE.Group();
  private logo?: ChestLogo;
  private helmet?: HelmetSwap;
  /** L'écusson ou la combinaison se montrent (`showPrints`) : un changement de personnage le garde. */
  private prints = true;
  /** Projette une ombre (`castShadows`). */
  private casting = true;
  private table!: PoseTable;
  private wheelRadius = 1;
  private readonly qa = new THREE.Quaternion();
  private readonly qb = new THREE.Quaternion();
  private readonly qc = new THREE.Quaternion();
  private readonly qd = new THREE.Quaternion();

  /** `prepare` : l'écusson ou la combinaison attendent d'être compilés pour paraître (un autre coureur, en pleine sortie). */
  constructor(
    assets: RiderAssets,
    kit?: Kit,
    private readonly prepare?: Prepare,
  ) {
    this.material = new RegionMaterial(kit);
    this.group.add(this.rig);
    this.mount(assets.bike);
    this.attach(assets.avatar);
    this.pose();
  }

  /** Change de vélo (route, triathlon) sur place : même groupe, même tenue, même angle de pédalier. */
  setBike(model: THREE.Group): void {
    if (model === this.model) return;
    this.rig.remove(this.bike);
    this.mount(model);
    this.pose();
  }

  /** La tenue et, avec elle, les options du vélo. */
  dress(kit: Kit): void {
    this.material.paint(kit);
    showBikeOptions(this.bike, kit);
  }

  private mount(model: THREE.Group): void {
    const bike = model.clone(true);
    this.wear(bike);
    showBikeOptions(bike, this.material.worn);
    this.rig.add(bike);
    const find = (name: string) => {
      const o = bike.getObjectByName(name);
      if (!o) throw new Error(`modèle incomplet : ${name} absent`);
      return o;
    };
    this.frontWheel = find(BIKE_NODE.frontWheel);
    this.rearWheel = find(BIKE_NODE.rearWheel);
    this.crankset = find(BIKE_NODE.crankset);
    this.pedalL = find(BIKE_NODE.pedalL);
    this.pedalR = find(BIKE_NODE.pedalR);
    this.wheelRadius = this.frontWheel.position.y;
    this.model = model;
    this.bike = bike;

    let table = tables.get(model);
    if (!table) tables.set(model, (table = buildTable(readBikeFit(model), SEATED)));
    this.table = table;
    let still = stillTables.get(model);
    if (!still) stillTables.set(model, (still = buildTable(readBikeFit(model), SEATED_STILL)));
    this.stillTable = still;
    this.standTables = null;
    this.straddleTable = null;
  }

  /** Prend un autre personnage (modèle `avatar` du même squelette), sur place : même groupe, même tenue, même pose. */
  setAvatar(source: THREE.Group): void {
    this.logo?.dispose();
    this.helmet?.dispose();
    this.rig.remove(this.avatar);
    this.attach(source);
    this.pose();
  }

  private attach(source: THREE.Group): void {
    const avatar = cloneSkinned(source) as THREE.Group;
    this.wear(avatar);
    this.rig.add(avatar);
    this.bones = SKELETON.map((b) => {
      const o = avatar.getObjectByName(b.bone);
      if (!o) throw new Error(`modèle incomplet : ${b.bone} absent`);
      return o;
    });
    this.logo = new ChestLogo(avatar, this.material, this.material.worn, this.prepare);
    this.logo.show(this.prints);
    this.helmet = new HelmetSwap(avatar, this.material, () => this.casting);
    this.avatar = avatar;
  }

  private wear(root: THREE.Object3D): void {
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.material = this.material;
      mesh.castShadow = this.casting && !mesh.userData.noShadow;
      mesh.receiveShadow = true;
    });
  }

  /** Donne ou retire son ombre portée au vélo et au cycliste. */
  castShadows(on: boolean): void {
    this.casting = on;
    this.rig.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) mesh.castShadow = on && !mesh.userData.noShadow;
    });
  }

  /** L'écusson ou la combinaison se voient (état de développement, scénarios de bout en bout). */
  get printVisible(): boolean {
    return !!this.logo?.visible;
  }

  /** Cache ou remontre l'écusson et la combinaison, sans les refaire. */
  showPrints(shown: boolean): void {
    this.prints = shown;
    this.logo?.show(shown);
  }

  /** Libère ce qui n'est qu'à ce coureur : sa matière et ses impressions. */
  dispose(): void {
    this.logo?.dispose();
    this.helmet?.dispose();
    this.material.dispose();
  }

  /**
   * Fait tourner pédalier et roues : `cadenceRpm` en tours par minute, `speedMs` en m/s ; `grounded` : pied à terre ;
   * `sway` : ampleur voulue du balancier du bassin (`pelvisSway`, effort inconnu par défaut).
   */
  animate(dtS: number, cadenceRpm: number, speedMs: number, standing = false, grounded = 0, sway = pelvisSway(cadenceRpm)) {
    this.grounded = grounded;
    this.swayClock += dtS;
    this.sway += Math.sign(sway - this.sway) * Math.min(Math.abs(sway - this.sway), dtS * SWAY_RATE);
    // Le pied qui se pose arrête le pédalage et amène la manivelle à sa place.
    if (grounded > 0) this.crank = groundedCrank(this.crank, grounded);
    else {
      const next = this.crank + (cadenceRpm / 60) * TAU * dtS;
      this.turns += Math.floor(next / TAU);
      this.crank = next % TAU;
    }
    if (grounded > 0 && !this.straddleTable) {
      let t = straddleTables.get(this.model);
      if (!t) straddleTables.set(this.model, (t = poseTable([solveStraddlePose(readBikeFit(this.model))])));
      this.straddleTable = t;
    }
    const want = standing ? 1 : 0;
    this.stand += Math.sign(want - this.stand) * Math.min(Math.abs(want - this.stand), dtS * STAND_RATE);
    if (this.stand > 0 && !this.standTables) {
      let still = standingStillTables.get(this.model);
      if (!still) standingStillTables.set(this.model, (still = buildTable(readBikeFit(this.model), STANDING_STILL)));
      let full = standingTables.get(this.model);
      if (!full) standingTables.set(this.model, (full = buildTable(readBikeFit(this.model), STANDING)));
      this.standTables = { still, full };
    }
    const spin = (speedMs / this.wheelRadius) * dtS;
    this.frontWheel.rotation.x += spin;
    this.rearWheel.rotation.x += spin;
    this.pose();
  }

  get crankAngle(): number {
    return this.crank;
  }

  /** Ampleur actuelle du balancier du bassin, de 0 (immobile) à 1. */
  get swayAmount(): number {
    return this.sway;
  }

  /** Part de danseuse actuelle, de 0 (assis) à 1 (debout sur les pédales). */
  get standAmount(): number {
    return this.stand;
  }

  /** Angle du pédalier imposé (aperçus, captures). */
  setCrank(angle: number) {
    this.crank = ((angle % TAU) + TAU) % TAU;
    this.pose();
  }

  private pose() {
    const a = this.crank;
    const sway = this.sway * swayVariation(this.swayClock, this.swaySeed);
    const up = this.standTables;
    const w = up ? smoothstep(0, 1, this.stand) : 0;
    // En danseuse, aucun coup de pédale ne ressemble au précédent : le vélo et le corps ont chacun leur ampleur.
    const stroke = 2 * this.turns + (a - LEAN_PEAK) / Math.PI;
    const tilt = this.sway * strokeVariation(stroke, 2 * this.rank, DANCE_LEAN_LOW);
    const dance = this.sway * strokeVariation(stroke, 2 * this.rank + 1, DANCE_BODY_LOW);
    // Assis, le vélo reste droit ; en danseuse, il se couche sous le coureur, d'autant plus que celui-ci appuie.
    this.rig.rotation.z = w * tilt * bikeLean(a);
    this.crankset.rotation.x = a;
    // Les pédales suivent l'inclinaison du pied ; elles sont portées par le pédalier, d'où la soustraction.
    this.pedalL.rotation.x = footPitch(a) + w * STANDING.dance.toe - a;
    this.pedalR.rotation.x = footPitch(a + Math.PI) + w * STANDING.dance.toe - a;

    const f = (a / TAU) * SAMPLES;
    const k0 = Math.floor(f) % SAMPLES;
    const k1 = (k0 + 1) % SAMPLES;
    const t = f - Math.floor(f);
    const n = this.bones.length;
    const down = this.grounded > 0 ? this.straddleTable : null;
    /** La rotation de l'os `i` entre les deux échantillons voisins de `table`, dans `out`. */
    const sample = (table: PoseTable, i: number, out: THREE.Quaternion) => {
      out.fromArray(table.quats, (k0 * n + i) * 4);
      return out.slerp(this.qb.fromArray(table.quats, (k1 * n + i) * 4), t);
    };
    for (let i = 0; i < n; i++) {
      sample(this.stillTable, i, this.qa);
      if (sway > 0) this.qa.slerp(sample(this.table, i, this.qc), sway);
      if (up && w > 0) {
        sample(up.still, i, this.qd);
        if (dance > 0) this.qd.slerp(sample(up.full, i, this.qc), dance);
        this.qa.slerp(this.qd, w);
      }
      if (down) this.qa.slerp(this.qc.fromArray(down.quats, i * 4), this.grounded);
      this.bones[i]!.quaternion.copy(this.qa);
    }
    this.gaze.apply(this.bones);
    const p = this.bones[0]!.position;
    /** La position du bassin, coordonnée `axis`, entre la table immobile et la table à pleine ampleur. */
    const root = (still: PoseTable, full: PoseTable, amount: number, axis: 0 | 1 | 2) => {
      const at = ({ roots }: PoseTable) => roots[k0 * 3 + axis]! + (roots[k1 * 3 + axis]! - roots[k0 * 3 + axis]!) * t;
      const from = at(still);
      return from + (at(full) - from) * amount;
    };
    const { stillTable, table } = this;
    p.set(root(stillTable, table, sway, 0), root(stillTable, table, sway, 1), root(stillTable, table, sway, 2));
    if (up && w > 0) {
      p.x += (root(up.still, up.full, dance, 0) - p.x) * w;
      p.y += (root(up.still, up.full, dance, 1) - p.y) * w;
      p.z += (root(up.still, up.full, dance, 2) - p.z) * w;
    }
    if (down) {
      const g = this.grounded;
      p.x += (down.roots[0]! - p.x) * g;
      p.y += (down.roots[1]! - p.y) * g;
      p.z += (down.roots[2]! - p.z) * g;
    }
  }
}
