import * as THREE from 'three/webgpu';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { WALK_SPEED, type GarageFrame } from '../../domain/garage/director';
import type { GarageItem } from '../../domain/garage/layout';
import { RegionMaterial, type Kit } from '../core/region-material';
import { ARM_BONES, glanceAt, glanceWait, solveCarryPose, solveLeanPose, solveReachPose, solveWritePose } from '../riders/garage-pose';
import { SKELETON } from '../riders/rider-pose';
import { poseTable, type PoseTable } from '../riders/rider';
import { solveStandPose, solveStridePose, strideLength, WALK_SHAPE } from '../riders/run-pose';

/** Échantillons d'une foulée de marche, et d'un aller-retour du feutre. */
const WALK_SAMPLES = 48;
const WRITE_SAMPLES = 16;
/** Longueur d'une foulée (deux pas), en m : la phase avance avec la distance parcourue, et les pieds ne glissent pas. */
const STRIDE_M = strideLength(WALK_SHAPE);
/** Les plus petits pas (au départ, à l'arrivée, sur place), en part d'une foulée entière. */
const SHORT_STEP = 0.45;
/** Sur place : en deçà de cette vitesse de rotation (rad/s) il ne bouge pas les pieds ; au-delà, un radian vaut ces mètres. */
const TURN_STEP = 0.3;
const TURN_M = 0.2;
/** Allers-retours du feutre par seconde ; vitesse des fondus entre gestes, en 1/s. */
const WRITE_HZ = 1.4;
const BLEND_RATE = 5;
/** Au repos, adossé au mur : le corps pivote vers lui autour des pieds, en rad. */
const LEAN_TILT = 0.1;

interface Tables {
  walk: PoseTable;
  stand: PoseTable;
  reach: PoseTable;
  carry: PoseTable;
  write: PoseTable;
  lean: PoseTable;
}

const tables = (): Tables => ({
    walk: poseTable(Array.from({ length: WALK_SAMPLES }, (_, k) => solveStridePose(k / WALK_SAMPLES, WALK_SHAPE))),
    stand: poseTable([solveStandPose()]),
    reach: poseTable([solveReachPose()]),
    carry: poseTable([solveCarryPose()]),
    write: poseTable(Array.from({ length: WRITE_SAMPLES }, (_, k) => solveWritePose(k / WRITE_SAMPLES))),
    lean: poseTable([solveLeanPose()]),
});

const ARM_INDEX = new Set(ARM_BONES.map((b) => SKELETON.findIndex((s) => s.bone === b)));
const NECK = SKELETON.findIndex((s) => s.bone === 'neck');
const HEAD = SKELETON.findIndex((s) => s.bone === 'head');
const UP = new THREE.Vector3(0, 1, 0);

/**
 * Le personnage du garage : le cycliste debout (`garage.glb`), qui marche, tend les bras, porte un carton, écrit au
 * tableau, d'après l'image que rend le metteur en scène (`GarageFrame`). Il porte ce qui a été installé sur lui : la
 * ceinture cardio et le capteur de foulée.
 */
export class GarageRider {
  readonly group = new THREE.Group();
  readonly material: RegionMaterial;
  private readonly bones: THREE.Object3D[];
  private readonly t = tables();
  private walkPhase = 0;
  private writePhase = 0;
  private walkW = 0;
  private readonly w = { reach: 0, carry: 0, write: 0 };
  /** Adossé au mur (1) ou debout (0) ; il l'est dès l'ouverture. */
  private leanW = 1;
  private glanceT = 0;
  private glancing = false;
  private readonly strap: THREE.Object3D;
  private readonly pod: THREE.Object3D;
  private readonly carton: THREE.Mesh;
  private readonly q = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
  private readonly p = [new THREE.Vector3(), new THREE.Vector3()];

  constructor(source: THREE.Group, kit?: Kit) {
    const avatar = cloneSkinned(source) as THREE.Group;
    this.material = new RegionMaterial(kit);
    avatar.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.material = this.material;
      mesh.castShadow = true;
      mesh.frustumCulled = false; // les bras sortent de la boîte de la pose de liaison
    });
    this.group.add(avatar);
    this.bones = SKELETON.map((b) => {
      const o = avatar.getObjectByName(b.bone);
      if (!o) throw new Error(`modèle incomplet : ${b.bone} absent`);
      return o;
    });
    const bone = (name: string) => this.bones[SKELETON.findIndex((b) => b.bone === name)]!;

    // Ceinture cardio : une sangle autour du bas de la poitrine (os `chest`, y le long du buste), son boîtier devant.
    const dark = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, roughness: 0.6 });
    this.strap = new THREE.Group();
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.012, 6, 28), dark);
    band.rotation.x = Math.PI / 2;
    band.scale.set(1.12, 0.82, 1);
    const sensor = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.035, 0.02), new THREE.MeshStandardMaterial({ color: 0xd1453b, roughness: 0.5 }));
    sensor.position.set(0, 0, 0.118);
    this.strap.add(band, sensor);
    this.strap.position.set(0, 0.03, 0.005);
    bone('chest').add(this.strap);

    // Capteur de foulée : clipsé sur le côté extérieur de la chaussure droite (os `foot_r`, y vers l'avant du pied, −z vers le haut).
    this.pod = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.05, 0.03), new THREE.MeshStandardMaterial({ color: 0xf2a33a, roughness: 0.5 }));
    this.pod.position.set(-0.045, 0.02, -0.05);
    bone('foot_r').add(this.pod);

    // Le carton qu'il rapporte du placard, tenu devant lui.
    this.carton = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 0.3), new THREE.MeshStandardMaterial({ color: 0xd9b98a, roughness: 0.9, flatShading: true }));
    this.carton.position.set(0, 1.05, 0.33);
    this.carton.castShadow = true;
    this.group.add(this.carton);

    this.setWorn({ hr: false, footpod: false });
    this.pose(0);
  }

  /** Ce qu'il porte sur lui. */
  setWorn(worn: { hr: boolean; footpod: boolean }): void {
    this.strap.visible = worn.hr;
    this.pod.visible = worn.footpod;
  }

  dress(kit: Kit): void {
    this.material.paint(kit);
  }

  /** Avance l'animation de `dtS` et place le personnage d'après l'image du metteur en scène. */
  animate(dtS: number, f: GarageFrame, carrying: GarageItem | null = f.carrying): void {
    this.group.position.set(f.x, 0, f.z);
    this.group.rotation.order = 'YXZ';
    this.group.rotation.y = f.yaw;
    this.carton.visible = !!carrying;
    const turning = Math.abs(f.turn) > TURN_STEP;
    const stride = f.speed > 0 ? Math.max(SHORT_STEP, f.speed / WALK_SPEED) : turning ? SHORT_STEP : 0;
    // Il repart toujours jambes rassemblées, le pied gauche au sol sous lui.
    if (this.walkW === 0) this.walkPhase = WALK_SHAPE.stance / 2;
    const moved = f.speed * dtS + (turning ? Math.abs(f.turn) * dtS * TURN_M : 0);
    // Des pas raccourcis (l'allure se mêle à la pose debout) reviennent plus souvent.
    this.walkPhase = (this.walkPhase + moved / (STRIDE_M * Math.max(SHORT_STEP, this.walkW))) % 1;
    this.writePhase = (this.writePhase + dtS * WRITE_HZ) % 1;
    const toward = (from: number, to: number) => from + Math.sign(to - from) * Math.min(Math.abs(to - from), dtS * BLEND_RATE);
    this.walkW = toward(this.walkW, stride);
    this.w.reach = toward(this.w.reach, f.act === 'reach' ? 1 : 0);
    this.w.carry = toward(this.w.carry, f.act === 'carry' || !!carrying ? 1 : 0);
    this.w.write = toward(this.w.write, f.act === 'write' ? 1 : 0);
    this.leanW = toward(this.leanW, f.atHome && !f.busy && f.speed === 0 ? 1 : 0);
    // Les coups d'œil reprennent du début chaque fois qu'il revient s'adosser.
    this.glanceT = this.leanW > 0 ? this.glanceT + dtS : 0;
    this.group.rotation.x = -LEAN_TILT * this.leanW;
    this.pose(dtS);
  }

  /** Adossé et immobile : dans combien de ms il tourne la tête ; `undefined` s'il n'est pas au repos. */
  get idleWakeMs(): number | undefined {
    if (this.leanW < 1 || this.glancing) return undefined;
    return Math.max(1, glanceWait(this.glanceT) * 1000);
  }

  /** Le personnage est en mouvement (un fondu n'est pas fini) : la vue doit continuer de dessiner. */
  get settling(): boolean {
    return this.walkW > 0 || (this.leanW > 0 && this.leanW < 1) || this.glancing || Object.values(this.w).some((v) => v > 0 && v < 1);
  }

  private pose(_dtS: number) {
    const { walk, stand, reach, carry, write, lean } = this.t;
    const n = this.bones.length;
    const at = (table: PoseTable, k: number, i: number, out: THREE.Quaternion) => out.fromArray(table.quats, (k * n + i) * 4);
    const fw = this.walkPhase * WALK_SAMPLES;
    const w0 = Math.floor(fw) % WALK_SAMPLES;
    const w1 = (w0 + 1) % WALK_SAMPLES;
    const wt = fw - Math.floor(fw);
    const fr = this.writePhase * WRITE_SAMPLES;
    const r0 = Math.floor(fr) % WRITE_SAMPLES;
    const r1 = (r0 + 1) % WRITE_SAMPLES;
    const rt = fr - Math.floor(fr);
    const [qa, qb, qc] = this.q;
    for (let i = 0; i < n; i++) {
      at(stand, 0, i, qa!);
      if (this.leanW > 0) qa!.slerp(at(lean, 0, i, qb!), this.leanW);
      if (this.walkW > 0) qa!.slerp(at(walk, w0, i, qb!).slerp(at(walk, w1, i, qc!), wt), this.walkW);
      if (ARM_INDEX.has(i)) {
        if (this.w.carry > 0) qa!.slerp(at(carry, 0, i, qb!), this.w.carry);
        if (this.w.reach > 0) qa!.slerp(at(reach, 0, i, qb!), this.w.reach);
        if (this.w.write > 0) qa!.slerp(at(write, r0, i, qb!).slerp(at(write, r1, i, qc!), rt), this.w.write);
      }
      this.bones[i]!.quaternion.copy(qa!);
    }
    // Adossé, il regarde à gauche, puis à droite : le cou et la tête se partagent le mouvement.
    const g = glanceAt(this.glanceT);
    this.glancing = this.leanW > 0 && g.moving;
    const turn = g.yaw * this.leanW;
    if (turn) {
      this.bones[NECK]!.quaternion.multiply(qc!.setFromAxisAngle(UP, turn * 0.4));
      this.bones[HEAD]!.quaternion.multiply(qc!.setFromAxisAngle(UP, turn * 0.6));
    }
    const [pa, pb] = this.p;
    pa!.fromArray(walk.roots, w0 * 3).lerp(pb!.fromArray(walk.roots, w1 * 3), wt);
    const standY = stand.roots[1]!;
    const y = standY + (pa!.y - standY) * this.walkW;
    this.bones[0]!.position.set(pa!.x * this.walkW, y, 0);
  }
}
