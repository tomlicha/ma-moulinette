import * as THREE from 'three/webgpu';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { Gait } from '../../domain/run/energetics';
import { RegionMaterial, type Kit } from '../core/region-material';
import { SKELETON } from './rider-pose';
import { poseTable, type PoseTable } from './rider';
import { RUN_SHAPE, solveStandPose, solveStridePose, WALK_SHAPE } from './run-pose';

/** Poses précalculées par foulée (deux pas) : interpolées entre deux échantillons. */
const SAMPLES = 48;
/** Vitesse du fondu entre l'arrêt, la marche et la course, en 1/s (environ 0,3 s). */
const BLEND_RATE = 3.5;

interface Tables {
  run: PoseTable;
  walk: PoseTable;
  stand: PoseTable;
}

/** Les tables ne dépendent que de l'avatar : calculées une fois, partagées par tous les coureurs. */
const tables = new WeakMap<THREE.Object3D, Tables>();

function buildTables(): Tables {
  const cycle = (shape: typeof RUN_SHAPE) => poseTable(Array.from({ length: SAMPLES }, (_, k) => solveStridePose(k / SAMPLES, shape)));
  return { run: cycle(RUN_SHAPE), walk: cycle(WALK_SHAPE), stand: poseTable([solveStandPose()]) };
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
  private readonly bones: THREE.Object3D[];
  private readonly tables: Tables;
  private phase = 0;
  /** Part de course face à la marche (0 : marche, 1 : course) et part d'arrêt, lissées. */
  private runW = 1;
  private standW = 1;
  private readonly qa = new THREE.Quaternion();
  private readonly qb = new THREE.Quaternion();
  private readonly qc = new THREE.Quaternion();
  private readonly qd = new THREE.Quaternion();
  private readonly pa = new THREE.Vector3();
  private readonly pb = new THREE.Vector3();

  constructor(source: THREE.Group, kit?: Kit) {
    const avatar = cloneSkinned(source) as THREE.Group;
    this.material = new RegionMaterial(kit);
    avatar.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.material = this.material;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // Bras et jambes balancent loin de la pose de liaison : la boîte d'origine ne les contient pas toujours.
      mesh.frustumCulled = false;
    });
    this.group.add(avatar);
    this.bones = SKELETON.map((b) => {
      const o = avatar.getObjectByName(b.bone);
      if (!o) throw new Error(`modèle incomplet : ${b.bone} absent`);
      return o;
    });
    let t = tables.get(source);
    if (!t) tables.set(source, (t = buildTables()));
    this.tables = t;
    this.pose();
  }

  /** Fait avancer la foulée : `cadenceSpm` en pas par minute, `gait` l'allure du moment (arrêt, marche, course). */
  animate(dtS: number, cadenceSpm: number, gait: Gait) {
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
    for (let i = 0; i < n; i++) {
      sample(walk, k0, i, this.qa).slerp(sample(walk, k1, i, this.qb), t);
      sample(run, k0, i, this.qc).slerp(sample(run, k1, i, this.qb), t);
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
    root(run, k0, k1, this.pa);
    const x = (walkX + (this.pa.x - walkX) * this.runW) * (1 - this.standW);
    let y = walkY + (this.pa.y - walkY) * this.runW;
    y += (stand.roots[1]! - y) * this.standW;
    this.bones[0]!.position.set(x, y, 0);
  }
}
