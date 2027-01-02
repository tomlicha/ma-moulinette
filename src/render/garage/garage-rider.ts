import { handCurl } from '../riders/hand-curl';
import * as THREE from 'three/webgpu';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { BIKE_AHEAD_M, BIKE_SIDE_M, WALK_SPEED, type GarageFrame } from '../../domain/garage/director';
import type { FitGesture } from '../../domain/garage/fit';
import { RegionMaterial, type Kit } from '../core/region-material';
import { ChestLogo } from '../riders/chest-logo';
import { HelmetSwap } from '../riders/helmet-swap';
import {
  ARM_BONES,
  glanceAt,
  glanceWait,
  HOLD_BONES,
  solveHelmetPose,
  solveRestPose,
  restAt,
  restWait,
  TUCKED_HAND,
  solveHoldPose,
  solveMountPose,
  modelLifeAt,
  solveTendPose,
  solveStraddlePose,
  solveWritePose,
  STRADDLE_CRANK,
  waitLifeAt,
  waitLifeWake,
} from '../riders/garage-pose';
import { SKELETON, solvePose, solveTorsoAngle, v3, type BikeFit, type V3 } from '../riders/rider-pose';
import { poseTable, type PoseTable } from '../riders/rider';
import { runShapeAt, solveStandPose, solveStridePose, strideLength, WALK_SHAPE } from '../riders/run-pose';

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
/** Échantillons du passage d'une attitude de repos à l'autre (un de plus pour sa fin). */
const REST_SAMPLES = 30;
/** Penché sur le vélo ou les chaussures : le corps incliné vers l'avant autour des pieds, en rad. */
const TEND_TILT = 0.32;
/** Au vestiaire : amplitude de la respiration (rad, au buste) et du balancement d'une jambe sur l'autre (rad, autour des pieds). */
const SWAY_RAD = 0.022;
/** Il regarde ses pieds : la tête penchée, en rad. */
const LOOK_DOWN = 0.5;
/** Il trottine (course à pied) dès cette vitesse, en m/s ; en deçà, il marche. */
const TROT_FROM = 1.4;
/** Échantillons d'une foulée de course et d'un tour de pédale. */
const TROT_SAMPLES = 48;
const PEDAL_SAMPLES = 72;
/** Échantillons de l'enjambement (un de plus pour sa fin). */
const MOUNT_SAMPLES = 60;
/** Vitesse à laquelle la marche s'efface devant l'enjambement, en 1/s. */
const MOUNT_BLEND = 12;
const TAU = Math.PI * 2;
/** Cadence du pédalier en partant : tr/min, selon la vitesse du vélo (m/s) ; elle ne dépasse pas le plafond. */
const CADENCE_BASE = 30;
const CADENCE_PER_MS = 14;
const CADENCE_MAX = 95;

/** Ce que le personnage sait du vélo : ses points d'appui, et où il est quand on le décroche (repère du personnage). */
export interface GarageBike {
  fit: BikeFit;
  /** Le pied du vélo (sous le pédalier) quand il est sur le trainer, vu du personnage à la place où il le décroche. */
  onTrainer: V3;
}

interface Tables {
  walk: PoseTable;
  trot: PoseTable;
  stand: PoseTable;
  tend: PoseTable;
  write: PoseTable;
  lean: PoseTable;
  unhook: PoseTable;
  push: PoseTable;
  straddle: PoseTable;
  mount: PoseTable;
  pedal: PoseTable;
  helmetStand: PoseTable;
  helmetSeat: PoseTable;
}

const TROT_SHAPE = runShapeAt(0);
/** Longueur d'une foulée de course, en m. */
const TROT_STRIDE_M = strideLength(TROT_SHAPE);

const tables = (bike: GarageBike): Tables => {
  // En selle, ce personnage a les mains au repos (il se tient debout le reste du temps) : elles se tournent autrement.
  const seated: BikeFit = { ...bike.fit, hands: 'relaxed' };
  const straddle = solveStraddlePose(seated);
  const torso = solveTorsoAngle(seated);
  return {
    walk: poseTable(Array.from({ length: WALK_SAMPLES }, (_, k) => solveStridePose(k / WALK_SAMPLES, WALK_SHAPE))),
    trot: poseTable(Array.from({ length: TROT_SAMPLES }, (_, k) => solveStridePose(k / TROT_SAMPLES, TROT_SHAPE))),
    stand: poseTable([solveStandPose()]),
    tend: poseTable([solveTendPose()]),
    write: poseTable(Array.from({ length: WRITE_SAMPLES }, (_, k) => solveWritePose(k / WRITE_SAMPLES))),
    lean: poseTable(Array.from({ length: REST_SAMPLES + 1 }, (_, k) => solveRestPose(k / REST_SAMPLES))),
    unhook: poseTable([solveHoldPose(seated, bike.onTrainer)]),
    push: poseTable([solveHoldPose(seated, v3(-BIKE_SIDE_M, 0, -BIKE_AHEAD_M))]),
    straddle: poseTable([straddle]),
    mount: poseTable(Array.from({ length: MOUNT_SAMPLES + 1 }, (_, k) => solveMountPose(seated, k / MOUNT_SAMPLES))),
    pedal: poseTable(Array.from({ length: PEDAL_SAMPLES }, (_, k) => solvePose(seated, (k / PEDAL_SAMPLES) * TAU, torso))),
    helmetStand: poseTable([solveHelmetPose(solveStandPose())]),
    helmetSeat: poseTable([solveHelmetPose(straddle)]),
  };
};

/** Les points d'une semelle, dans le repère de son os de pied. */
interface Sole {
  foot: THREE.Object3D;
  points: THREE.Vector3[];
}

/** Au-dessus de cette hauteur à la pose de liaison (m), un sommet du pied ne peut pas toucher le sol. */
const SOLE_BELOW = 0.04;

/** Le dessous des deux chaussures, lu une fois sur le maillage (à la pose de liaison, debout au sol). */
function solesOf(avatar: THREE.Group): Sole[] {
  const soles: Sole[] = [];
  avatar.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const { position, skinIndex } = mesh.geometry.attributes;
    mesh.skeleton.bones.forEach((foot, j) => {
      if (foot.name !== 'foot_l' && foot.name !== 'foot_r') return;
      const points: THREE.Vector3[] = [];
      for (let i = 0; i < position!.count; i++) {
        if (skinIndex!.getX(i) !== j) continue;
        const v = new THREE.Vector3().fromBufferAttribute(position!, i).applyMatrix4(mesh.bindMatrix);
        if (v.y < SOLE_BELOW) points.push(v.applyMatrix4(mesh.skeleton.boneInverses[j]!));
      }
      soles.push({ foot, points });
    });
  });
  return soles;
}

/** Un pied se pose à chaque demi-foulée (`solveStridePose` : le gauche à 0, le droit à la moitié). */
const landed = (from: number, to: number) => Math.floor(from * 2) !== Math.floor(to * 2);

const indexOf = (bones: readonly string[]) => new Set(bones.map((b) => SKELETON.findIndex((s) => s.bone === b)));
const ARM_INDEX = indexOf(ARM_BONES);
const HAND_L = SKELETON.findIndex((s) => s.bone === 'hand_l');
/** Le rayon du bras que la main droite enserre, bras croisés (m). */
const GRIP_RADIUS_M = 0.05;
const HOLD_INDEX = indexOf(HOLD_BONES);
const NECK = SKELETON.findIndex((s) => s.bone === 'neck');
const HEAD = SKELETON.findIndex((s) => s.bone === 'head');
const LEFT = new THREE.Vector3(1, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);
const FEET = [SKELETON.findIndex((s) => s.bone === 'foot_l'), SKELETON.findIndex((s) => s.bone === 'foot_r')];

/**
 * Le personnage du garage : le cycliste debout (`garage.glb`), qui marche, se penche sur le vélo ou les chaussures, écrit au
 * tableau, d'après l'image que rend le metteur en scène (`GarageFrame`). Au départ : il décroche le vélo, le pousse,
 * l'enjambe (assis, pied gauche au sol), attend avec quelques gestes de vie, puis pédale ; en course à pied, il trottine.
 * Il porte le capteur de foulée quand il est installé ; la ceinture cardio, sous le maillot, ne se voit pas.
 */
export class GarageRider {
  readonly group = new THREE.Group();
  readonly material: RegionMaterial;
  private bones: THREE.Object3D[] = [];
  private avatar = new THREE.Group();
  private helmet?: HelmetSwap;
  private soles: Sole[] = [];
  private readonly tilt = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  /** Force du pas posé pendant la dernière image (0 : aucun) : le son le joue. */
  footfall = 0;
  private walkPhase = 0;
  private trotPhase = 0;
  private writePhase = 0;
  private walkW = 0;
  private trotW = 0;
  /** Assis sur le vélo (1) ou debout (0) ; `rideW` : pédalant (1) ou pied à terre (0), une fois assis. */
  private seatW = 0;
  private rideW = 0;
  /** En train d'enjamber : le poids de la pose d'enjambement, et son avancement. */
  private mountW = 0;
  private mount = 0;
  /** Angle du pédalier (rad) : le vélo détaché le reprend. */
  private crank = STRADDLE_CRANK;
  private look = 0;
  private waitS = 0;
  private waiting = false;
  private lifeMoving = false;
  private readonly w = { tend: 0, fit: 0, write: 0, unhook: 0, push: 0, helmet: 0 };
  /** Au vestiaire (1) ou non (0) ; le temps passé à poser, en s ; le dernier geste d'essai (pour le reposer en douceur). */
  private modelW = 0;
  private modelT = 0;
  private gesture: FitGesture = 'torso';
  /** Adossé au mur (1) ou debout (0) ; il l'est dès l'ouverture. */
  private leanW = 1;
  private glanceT = 0;
  private glancing = false;
  private readonly pod: THREE.Object3D;
  private t: Tables;
  private curl: (k: number) => void = () => {};
  private readonly q = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
  private readonly p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

  constructor(source: THREE.Group, bike: GarageBike, kit?: Kit) {
    this.t = tables(bike);
    this.material = new RegionMaterial(kit);
    // Capteur de foulée : clipsé sur le côté extérieur de la chaussure droite (os `foot_r`, y vers l'avant du pied, −z vers le haut).
    this.pod = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.05, 0.03), new THREE.MeshStandardMaterial({ color: 0xf2a33a, roughness: 0.5 }));
    this.pod.position.set(-0.045, 0.02, -0.05);
    this.attach(source);

    this.setWorn({ footpod: false });
    this.pose();
  }

  /** Prend un autre personnage (modèle du même squelette), sur place : même groupe, même tenue, même geste en cours. */
  setAvatar(source: THREE.Group): void {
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
      mesh.castShadow = true;
      mesh.frustumCulled = false; // les bras sortent de la boîte de la pose de liaison
    });
    this.group.add(avatar);
    this.material.fit(avatar);
    this.bones = SKELETON.map((b) => {
      const o = avatar.getObjectByName(b.bone);
      if (!o) throw new Error(`modèle incomplet : ${b.bone} absent`);
      return o;
    });
    new ChestLogo(avatar, this.material, this.material.worn);
    this.helmet?.dispose();
    this.helmet = new HelmetSwap(avatar, this.material);
    this.bones[SKELETON.findIndex((b) => b.bone === 'foot_r')]!.add(this.pod);
    this.avatar = avatar;
    this.soles = solesOf(avatar);
    const grips = [handCurl(avatar, 'hand_l', -1, GRIP_RADIUS_M), handCurl(avatar, 'hand_r', 1, GRIP_RADIUS_M)];
    this.curl = (k) => grips.forEach((grip) => grip(k));
  }

  /** Change de vélo (route, triathlon) : ses gestes autour de lui se calculent sur les appuis du nouveau. */
  setBike(bike: GarageBike): void {
    this.t = tables(bike);
    this.pose();
  }

  /** Ce qu'il porte sur lui. */
  setWorn(worn: { footpod: boolean }): void {
    this.pod.visible = worn.footpod;
  }

  dress(kit: Kit): void {
    this.material.paint(kit);
  }

  /** Avance l'animation de `dtS` et place le personnage d'après l'image du metteur en scène. */
  animate(dtS: number, f: GarageFrame): void {
    this.group.position.set(f.x, 0, f.z);
    this.group.rotation.order = 'YXZ';
    this.group.rotation.y = f.yaw;
    const toward = (from: number, to: number, rate = BLEND_RATE) => from + Math.sign(to - from) * Math.min(Math.abs(to - from), dtS * rate);
    const turning = Math.abs(f.turn) > TURN_STEP;
    // Sur le vélo : il l'enjambe (`mount`, joué pose par pose), puis il est assis.
    const ridden = f.bike.on === 'ridden';
    const mounting = f.act === 'straddle';
    this.mount = f.mount;
    this.mountW = mounting ? toward(this.mountW, 1, MOUNT_BLEND) : 0;
    this.seatW = ridden && !mounting ? 1 : 0;
    // Course à pied : le vélo reste sur son trainer pendant tout le départ ; à cette allure, il trottine.
    const trotting = !ridden && f.exitDoor && f.bike.on === 'trainer' && f.act !== 'unhook' && f.speed >= TROT_FROM;
    const stride = ridden || trotting ? 0 : f.speed > 0 ? Math.min(1, Math.max(SHORT_STEP, f.speed / WALK_SPEED)) : turning ? SHORT_STEP : 0;
    // Il repart toujours jambes rassemblées, le pied gauche au sol sous lui.
    if (this.walkW === 0) this.walkPhase = WALK_SHAPE.stance / 2;
    if (this.trotW === 0) this.trotPhase = TROT_SHAPE.stance / 2;
    const moved = f.speed * dtS + (turning ? Math.abs(f.turn) * dtS * TURN_M : 0);
    const [walkFrom, trotFrom] = [this.walkPhase, this.trotPhase];
    // Des pas raccourcis (l'allure se mêle à la pose debout) reviennent plus souvent.
    this.walkPhase = (this.walkPhase + moved / (STRIDE_M * Math.max(SHORT_STEP, this.walkW))) % 1;
    this.trotPhase = (this.trotPhase + (f.speed * dtS) / TROT_STRIDE_M) % 1;
    this.writePhase = (this.writePhase + dtS * WRITE_HZ) % 1;
    this.walkW = toward(this.walkW, stride);
    this.trotW = toward(this.trotW, trotting ? 1 : 0);
    this.footfall = Math.max(landed(walkFrom, this.walkPhase) ? this.walkW : 0, landed(trotFrom, this.trotPhase) ? this.trotW : 0);
    this.w.tend = toward(this.w.tend, f.act === 'tend' ? 1 : 0);
    // Au vestiaire ou sa fiche ouverte : il pose et respire ; un essai ne bouge que la tête, jamais les bras.
    const posing = f.act === 'model' || f.act === 'fit';
    this.modelW = toward(this.modelW, posing ? 1 : 0);
    this.modelT = this.modelW > 0 ? this.modelT + dtS : 0;
    if (f.fit) this.gesture = f.fit.gesture;
    this.w.fit = f.fit ? Math.sin(Math.PI * f.fit.phase) : toward(this.w.fit, 0);
    this.w.write = toward(this.w.write, f.act === 'write' ? 1 : 0);
    this.w.unhook = toward(this.w.unhook, f.act === 'unhook' ? 1 : 0);
    this.w.push = toward(this.w.push, f.act === 'push' ? 1 : 0);
    this.leanW = toward(this.leanW, f.atHome && !f.busy && f.speed === 0 && !posing ? 1 : 0);
    // Les coups d'œil reprennent du début chaque fois qu'il revient s'adosser.
    this.glanceT = this.leanW > 0 ? this.glanceT + dtS : 0;
    this.group.rotation.x = -LEAN_TILT * this.leanW + TEND_TILT * this.w.tend;
    this.group.rotation.z = SWAY_RAD * modelLifeAt(this.modelT).shift * this.modelW;
    // À la porte, pied à terre ou debout : de temps en temps un regard dehors, la main au casque. Jamais de pédalage.
    this.waiting = f.act === 'wait';
    this.waitS = f.waitS;
    const life = waitLifeAt(f.waitS);
    this.look = toward(this.look, this.waiting ? life.look : 0);
    this.w.helmet = toward(this.w.helmet, this.waiting ? life.helmet : 0);
    this.lifeMoving = this.look !== (this.waiting ? life.look : 0) || (this.waiting && life.moving);
    // Il ne pédale qu'en roulant ; la cadence suit la vitesse du vélo.
    const rolling = f.act === 'ride' && ridden;
    this.rideW = toward(this.rideW, rolling ? 1 : 0);
    if (rolling) this.crank = (this.crank + (Math.min(CADENCE_MAX, CADENCE_BASE + CADENCE_PER_MS * f.speed) / 60) * TAU * dtS) % TAU;
    this.pose();
  }

  /** L'angle du pédalier (rad), que le vélo détaché reprend. */
  get crankAngle(): number {
    return this.crank;
  }

  /** Pied à terre à la porte (debout ou assis) : dans combien de ms le prochain geste de vie ; sinon, adossé, le prochain coup d'œil. */
  get idleWakeMs(): number | undefined {
    if (this.modelW > 0) return undefined; // au vestiaire, la scène dessine sans cesse
    if (this.waiting) return this.lifeMoving ? undefined : Math.max(1, waitLifeWake(this.waitS) * 1000);
    if (this.leanW < 1 || this.glancing || restAt(this.glanceT).moving) return undefined;
    return Math.max(1, Math.min(glanceWait(this.glanceT), restWait(this.glanceT)) * 1000);
  }

  /** Le personnage est en mouvement (un fondu n'est pas fini) : la vue doit continuer de dessiner. */
  get settling(): boolean {
    const fading = (v: number) => v > 0 && v < 1;
    return (
      this.walkW > 0 ||
      this.trotW > 0 ||
      this.rideW > 0 ||
      this.mountW > 0 ||
      fading(this.modelW) ||
      this.lifeMoving ||
      (this.leanW > 0 && this.leanW < 1) ||
      this.glancing ||
      (this.leanW > 0 && restAt(this.glanceT).moving) ||
      Object.values(this.w).some(fading)
    );
  }

  private pose() {
    const { walk, trot, stand, tend, write, lean, unhook, push, straddle, mount, pedal, helmetStand, helmetSeat } = this.t;
    const n = this.bones.length;
    const at = (table: PoseTable, k: number, i: number, out: THREE.Quaternion) => out.fromArray(table.quats, (k * n + i) * 4);
    const fw = this.walkPhase * WALK_SAMPLES;
    const w0 = Math.floor(fw) % WALK_SAMPLES;
    const w1 = (w0 + 1) % WALK_SAMPLES;
    const wt = fw - Math.floor(fw);
    const ft = this.trotPhase * TROT_SAMPLES;
    const t0 = Math.floor(ft) % TROT_SAMPLES;
    const t1 = (t0 + 1) % TROT_SAMPLES;
    const tt = ft - Math.floor(ft);
    const fr = this.writePhase * WRITE_SAMPLES;
    const r0 = Math.floor(fr) % WRITE_SAMPLES;
    const r1 = (r0 + 1) % WRITE_SAMPLES;
    const rt = fr - Math.floor(fr);
    const fp = (this.crank / TAU) * PEDAL_SAMPLES;
    const p0 = Math.floor(fp) % PEDAL_SAMPLES;
    const p1 = (p0 + 1) % PEDAL_SAMPLES;
    const pt = fp - Math.floor(fp);
    const fm = this.mount * MOUNT_SAMPLES;
    const m0 = Math.min(MOUNT_SAMPLES, Math.floor(fm));
    const m1 = Math.min(MOUNT_SAMPLES, m0 + 1);
    const mt = fm - m0;
    const fl = restAt(this.glanceT).k * REST_SAMPLES;
    const l0 = Math.min(REST_SAMPLES, Math.floor(fl));
    const l1 = Math.min(REST_SAMPLES, l0 + 1);
    const lt = fl - l0;
    const [qa, qb, qc, qd] = this.q;
    for (let i = 0; i < n; i++) {
      at(stand, 0, i, qa!);
      if (this.leanW > 0) qa!.slerp(at(lean, l0, i, qb!).slerp(at(lean, l1, i, qc!), lt), this.leanW);
      if (this.walkW > 0) qa!.slerp(at(walk, w0, i, qb!).slerp(at(walk, w1, i, qc!), wt), this.walkW);
      if (this.trotW > 0) qa!.slerp(at(trot, t0, i, qb!).slerp(at(trot, t1, i, qc!), tt), this.trotW);
      if (ARM_INDEX.has(i)) {
        if (this.w.tend > 0) qa!.slerp(at(tend, 0, i, qb!), this.w.tend);
        if (this.w.write > 0) qa!.slerp(at(write, r0, i, qb!).slerp(at(write, r1, i, qc!), rt), this.w.write);
      }
      // Il tient le vélo : le buste se penche avec les bras.
      if (HOLD_INDEX.has(i)) {
        if (this.w.unhook > 0) qa!.slerp(at(unhook, 0, i, qb!), this.w.unhook);
        if (this.w.push > 0) qa!.slerp(at(push, 0, i, qb!), this.w.push);
      }
      if (this.seatW > 0) {
        // Assis : pied à terre, ou pédalant (le pédalage ne se mêle qu'en roulant).
        at(straddle, 0, i, qb!);
        if (this.rideW > 0) qb!.slerp(at(pedal, p0, i, qc!).slerp(at(pedal, p1, i, qd!), pt), this.rideW);
        qa!.slerp(qb!, this.seatW);
      }
      if (this.mountW > 0) qa!.slerp(at(mount, m0, i, qb!).slerp(at(mount, m1, i, qc!), mt), this.mountW);
      if (this.w.helmet > 0 && ARM_INDEX.has(i)) {
        at(helmetStand, 0, i, qb!);
        if (this.seatW > 0) qb!.slerp(at(helmetSeat, 0, i, qc!), this.seatW);
        qa!.slerp(qb!, this.w.helmet);
      }
      this.bones[i]!.quaternion.copy(qa!);
    }
    // Bras croisés : les doigts se replient, la main droite sur le bras gauche, la gauche, réduite, sous le bras droit (et
    // les deux reprennent leur forme dès qu'il en sort).
    const crossed = restAt(this.glanceT).k * this.leanW;
    this.curl(crossed);
    this.bones[HAND_L]!.scale.set(1 + (TUCKED_HAND.x - 1) * crossed, 1 + (TUCKED_HAND.y - 1) * crossed, 1 + (TUCKED_HAND.z - 1) * crossed);
    // Adossé, il regarde à gauche, puis à droite ; à la porte, il tourne la tête de temps en temps : le cou et la tête se
    // partagent le mouvement debout, la tête seule le fait penché sur le vélo.
    const g = glanceAt(this.glanceT);
    this.glancing = this.leanW > 0 && g.moving;
    const pose = modelLifeAt(this.modelT);
    const turn = g.yaw * this.leanW + this.look + pose.look * this.modelW * (1 - this.w.fit);
    if (this.modelW > 0) {
      // Il regarde ses pieds quand il essaie des chaussures.
      if (this.gesture === 'feet' && this.w.fit > 0) this.bones[HEAD]!.quaternion.multiply(qc!.setFromAxisAngle(LEFT, LOOK_DOWN * this.w.fit));
    }
    if (turn) {
      this.bones[NECK]!.quaternion.multiply(qc!.setFromAxisAngle(UP, turn * 0.4 * (1 - this.seatW)));
      this.bones[HEAD]!.quaternion.multiply(qc!.setFromAxisAngle(UP, turn * (0.6 + 0.4 * this.seatW)));
    }
    const [pa, pb, pc] = this.p;
    pa!.fromArray(walk.roots, w0 * 3).lerp(pb!.fromArray(walk.roots, w1 * 3), wt);
    pc!.fromArray(trot.roots, t0 * 3).lerp(pb!.fromArray(trot.roots, t1 * 3), tt);
    const sx = stand.roots[0]!;
    const sy = stand.roots[1]!;
    const sz = stand.roots[2]!;
    let x = sx + (pa!.x - sx) * this.walkW + (pc!.x - sx) * this.trotW;
    let y = sy + (pa!.y - sy) * this.walkW + (pc!.y - sy) * this.trotW;
    let z = sz + (pa!.z - sz) * this.walkW + (pc!.z - sz) * this.trotW;
    if (this.seatW > 0) {
      // Le bassin passe sur la selle, et suit le pédalage une fois en route.
      pa!.fromArray(straddle.roots, 0);
      pc!.fromArray(pedal.roots, p0 * 3).lerp(pb!.fromArray(pedal.roots, p1 * 3), pt);
      pa!.lerp(pc!, this.rideW);
      x += (pa!.x - x) * this.seatW;
      y += (pa!.y - y) * this.seatW;
      z += (pa!.z - z) * this.seatW;
    }
    if (this.mountW > 0) {
      pa!.fromArray(mount.roots, m0 * 3).lerp(pb!.fromArray(mount.roots, m1 * 3), mt);
      x += (pa!.x - x) * this.mountW;
      y += (pa!.y - y) * this.mountW;
      z += (pa!.z - z) * this.mountW;
    }
    this.bones[0]!.position.set(x, y, z);
    this.ground();
  }

  /**
   * Les semelles sur le sol. Le corps penché pivote autour du point entre les pieds : les pieds reprennent l'inclinaison
   * inverse pour rester à plat, puis ce qui dépasse encore sous le sol remonte le personnage (jamais il ne descend).
   * Assis sur le vélo ou en l'enjambant, ce sont la selle et les pédales qui le portent : on n'y touche pas.
   */
  private ground(): void {
    this.group.position.y = 0;
    const onFoot = (1 - this.seatW) * (1 - this.mountW);
    if (onFoot <= 0) return;
    // L'inclinaison du groupe (sans son cap), à défaire sur chaque pied, dans le repère du personnage.
    this.tilt.setFromEuler(this.euler.set(this.group.rotation.x * onFoot, 0, this.group.rotation.z * onFoot, 'YXZ')).invert();
    for (const i of FEET) {
      const foot = this.bones[i]!;
      const parent = this.q[0]!.identity();
      for (let o = foot.parent; o && o !== this.group; o = o.parent) parent.premultiply(o.quaternion);
      const world = this.q[1]!.copy(parent).multiply(foot.quaternion).premultiply(this.tilt);
      foot.quaternion.copy(parent.invert().multiply(world));
    }
    this.group.updateMatrixWorld(true);
    const p = this.p[0]!;
    let low = 0;
    for (const { foot, points } of this.soles) for (const point of points) low = Math.min(low, p.copy(point).applyMatrix4(foot.matrixWorld).y);
    this.group.position.y = -low * onFoot;
  }
}
