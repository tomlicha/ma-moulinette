import * as THREE from 'three/webgpu';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { Gait } from '../../domain/run/energetics';
import { ChestLogo, decalSteps, type Prepare } from './chest-logo';
import { drain, type Steps } from '../../shared/util/background';
import { RegionMaterial, type Kit } from '../core/region-material';
import { SKELETON } from './rider-pose';
import { poseTable, type PoseTable } from './rider';
import { JOG_SPEED_MS, RUN_SPEEDS, runLevelAt, runShapeAt, shoulderShift, solveStandPose, solveStridePose, WALK_SHAPE, type GaitShape } from './run-pose';

/** Poses précalculées par foulée (deux pas) : interpolées entre deux échantillons. */
const SAMPLES = 48;
/** Vitesse du fondu entre l'arrêt, la marche et la course, en 1/s (environ 0,3 s). */
const BLEND_RATE = 3.5;
/** Longueur de l'avant-bras à l'écran, rapportée à celle du modèle : plié au coude, il paraissait long. */
const FOREARM_SCALE = 0.9;

const SHOULDERS = ['l', 'r'] as const;

/** La semelle de la chaussure de course est 1,6 cm sous l'endroit où la pose compte le sol (cheville à 7,5 cm) : l'avatar
 *  est remonté d'autant, sans quoi le pied s'enfonce dans la route. */
export const SOLE_DROP = 0.016;

/** Poses d'une allure de course, et le déplacement des deux épaules sur le buste à chaque échantillon. */
type RunTable = PoseTable & { shoulders: Float32Array };

interface Tables {
  /** Une table par vitesse de `RUN_SPEEDS`. */
  run: RunTable[];
  walk: PoseTable;
  stand: PoseTable;
}

/** Les tables ne dépendent que de l'avatar : calculées une fois, partagées par tous les coureurs. */
const tables = new WeakMap<THREE.Object3D, Tables>();

function* tableSteps(): Steps<Tables> {
  const poses = (shape: GaitShape) => Array.from({ length: SAMPLES }, (_, k) => solveStridePose(k / SAMPLES, shape));
  const run = (v: number): RunTable => {
    const list = poses(runShapeAt(v));
    const shifts = list.flatMap((p) => SHOULDERS.flatMap((s) => Object.values(shoulderShift(p, s))));
    return { ...poseTable(list), shoulders: new Float32Array(shifts) };
  };
  const runs: RunTable[] = [];
  for (const v of RUN_SPEEDS) {
    runs.push(run(v));
    yield;
  }
  const walk = poseTable(poses(WALK_SHAPE));
  yield;
  const stand = poseTable([solveStandPose()]);
  yield;
  return { run: runs, walk, stand };
}

/**
 * Ce que le premier coureur d'un modèle calcule d'un bloc (le dessin de son écusson, ses tables de poses), par étapes : à
 * dérouler au fil des images (`overFrames`) avant de le créer, là où une vue est déjà à l'écran.
 */
export function* runnerSteps(source: THREE.Group): Steps {
  yield* decalSteps(source);
  if (!tables.has(source)) tables.set(source, yield* tableSteps());
}

/**
 * Coureur à pied : l'avatar du coureur (`runner.glb`, le corps du cycliste lié debout, avec casquette et chaussures de
 * course), qui court ou marche au rythme de sa cadence. Origine au sol sous le
 * bassin, l'avant vers +Z, comme le cycliste. La phase de foulée avance avec la cadence (deux pas par cycle) ; l'allure
 * passe en fondu de l'arrêt à la marche et à la course, sans saut de pose.
 */
export class Runner {
  readonly group = new THREE.Group();
  readonly material: RegionMaterial;
  private bones: THREE.Object3D[] = [];
  /** Les deux bras sur le buste, et leur place dans le modèle : la course les en écarte un peu. */
  private shoulders: { bone: THREE.Object3D; rest: THREE.Vector3 }[] = [];
  private avatar = new THREE.Group();
  private logo?: ChestLogo;
  /** L'écusson ou la combinaison se montrent (`showPrints`) : un changement de personnage le garde. */
  private prints = true;
  /** Projette une ombre (`castShadows`). */
  private casting = true;
  private readonly tables: Tables;
  private phase = 0;
  /** Part de course face à la marche (0 : marche, 1 : course) et part d'arrêt, lissées. */
  private runW = 1;
  private standW = 1;
  /** Vitesse de la dernière foulée courue : elle choisit les deux allures de course mélangées. */
  private runSpeed = JOG_SPEED_MS;
  private readonly qa = new THREE.Quaternion();
  private readonly qb = new THREE.Quaternion();
  private readonly qc = new THREE.Quaternion();
  private readonly qd = new THREE.Quaternion();
  private readonly pa = new THREE.Vector3();
  private readonly pb = new THREE.Vector3();

  /** `prepare` : l'écusson ou la combinaison attendent d'être compilés pour paraître (un autre coureur, en pleine sortie). */
  constructor(
    source: THREE.Group,
    kit?: Kit,
    private readonly prepare?: Prepare,
  ) {
    this.material = new RegionMaterial(kit);
    this.attach(source);
    let t = tables.get(source);
    if (!t) tables.set(source, (t = drain(tableSteps())));
    this.tables = t;
    this.pose();
  }

  /** Prend un autre personnage (modèle du même squelette), sur place : même groupe, même tenue, même foulée. */
  setAvatar(source: THREE.Group): void {
    this.logo?.dispose();
    this.group.remove(this.avatar);
    this.attach(source);
    this.pose();
  }

  private attach(source: THREE.Group): void {
    const avatar = cloneSkinned(source) as THREE.Group;
    avatar.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.material = this.material;
      mesh.castShadow = this.casting;
      mesh.receiveShadow = true;
      // Bras et jambes balancent loin de la pose de liaison : la boîte d'origine ne les contient pas toujours.
      mesh.frustumCulled = false;
    });
    this.material.fit(avatar);
    avatar.position.y = SOLE_DROP;
    this.group.add(avatar);
    this.bones = SKELETON.map((b) => {
      const o = avatar.getObjectByName(b.bone);
      if (!o) throw new Error(`modèle incomplet : ${b.bone} absent`);
      return o;
    });
    this.logo = new ChestLogo(avatar, this.material, this.material.worn, this.prepare);
    this.logo.show(this.prints);
    this.shoulders = SHOULDERS.map((s) => {
      const bone = this.bones[SKELETON.findIndex((b) => b.bone === `upperarm_${s}`)]!;
      return { bone, rest: bone.position.clone() };
    });
    // La main se rapproche du coude : la peau de l'avant-bras suit, sur ce coureur seul.
    for (const name of ['hand_l', 'hand_r']) this.bones[SKELETON.findIndex((b) => b.bone === name)]!.position.multiplyScalar(FOREARM_SCALE);
    this.avatar = avatar;
  }

  /** Reprend la foulée de `other` là où elle en est : le même coureur, passé d'un modèle à un autre, ne saute pas. */
  resume(other: Runner): void {
    this.phase = other.phase;
    this.runW = other.runW;
    this.standW = other.standW;
    this.runSpeed = other.runSpeed;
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

  /** Donne ou retire son ombre portée. */
  castShadows(on: boolean): void {
    this.casting = on;
    this.avatar.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) mesh.castShadow = on && !mesh.userData.noShadow;
    });
  }

  dispose(): void {
    this.logo?.dispose();
    this.material.dispose();
  }

  /** Fait avancer la foulée : `cadenceSpm` en pas par minute, `gait` l'allure du moment (arrêt, marche, course),
   *  `speedMs` la vitesse, qui ouvre la foulée de course. */
  animate(dtS: number, cadenceSpm: number, gait: Gait, speedMs: number) {
    if (gait === 'run' && Number.isFinite(speedMs)) this.runSpeed = speedMs;
    this.phase = (this.phase + (Math.max(0, cadenceSpm) / 120) * dtS) % 1;
    const step = dtS * BLEND_RATE;
    const toward = (from: number, to: number) => from + Math.sign(to - from) * Math.min(Math.abs(to - from), step);
    this.standW = toward(this.standW, gait === 'stand' ? 1 : 0);
    // À l'arrêt, la jambe garde l'allure d'avant : elle se pose sans changer de foulée.
    if (gait !== 'stand') this.runW = toward(this.runW, gait === 'run' ? 1 : 0);
    this.pose();
  }

  private pose() {
    const { run, walk, stand } = this.tables;
    const f = this.phase * SAMPLES;
    const k0 = Math.floor(f) % SAMPLES;
    const k1 = (k0 + 1) % SAMPLES;
    const t = f - Math.floor(f);
    const n = this.bones.length;
    const sample = (table: PoseTable, k: number, i: number, out: THREE.Quaternion) => out.fromArray(table.quats, (k * n + i) * 4);
    const level = runLevelAt(this.runSpeed);
    const slow = run[level.low]!;
    const fast = run[level.high]!;
    for (let i = 0; i < n; i++) {
      sample(walk, k0, i, this.qa).slerp(sample(walk, k1, i, this.qb), t);
      sample(slow, k0, i, this.qc).slerp(sample(slow, k1, i, this.qb), t);
      sample(fast, k0, i, this.qd).slerp(sample(fast, k1, i, this.qb), t);
      this.qc.slerp(this.qd, level.t);
      this.qa.slerp(this.qc, this.runW);
      if (this.standW > 0) this.qa.slerp(sample(stand, 0, i, this.qd), this.standW);
      this.bones[i]!.quaternion.copy(this.qa);
    }
    const root = (table: PoseTable, k0: number, k1: number, out: THREE.Vector3) =>
      out.fromArray(table.roots, k0 * 3).lerp(this.pb.fromArray(table.roots, k1 * 3), t);
    root(walk, k0, k1, this.pa);
    const walkY = this.pa.y;
    // Le bassin se porte au-dessus du pied d'appui en marchant, à peine en courant.
    const walkX = this.pa.x;
    root(slow, k0, k1, this.pa);
    const slowX = this.pa.x;
    const slowY = this.pa.y;
    root(fast, k0, k1, this.pa);
    const runX = slowX + (this.pa.x - slowX) * level.t;
    const runY = slowY + (this.pa.y - slowY) * level.t;
    const x = (walkX + (runX - walkX) * this.runW) * (1 - this.standW);
    let y = walkY + (runY - walkY) * this.runW;
    y += (stand.roots[1]! - y) * this.standW;
    this.bones[0]!.position.set(x, y, 0);
    // Les épaules ne bougent sur le buste qu'en courant : elles reviennent à leur place avec la marche et l'arrêt.
    const running = this.runW * (1 - this.standW);
    this.shoulders.forEach(({ bone, rest }, side) => {
      const at = (table: RunTable, k: number, axis: number) => table.shoulders[(k * SHOULDERS.length + side) * 3 + axis]!;
      const shift = (axis: number) => {
        const a = at(slow, k0, axis) + (at(slow, k1, axis) - at(slow, k0, axis)) * t;
        const b = at(fast, k0, axis) + (at(fast, k1, axis) - at(fast, k0, axis)) * t;
        return (a + (b - a) * level.t) * running;
      };
      bone.position.set(rest.x + shift(0), rest.y + shift(1), rest.z + shift(2));
    });
  }
}
