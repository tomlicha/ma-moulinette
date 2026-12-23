import * as THREE from 'three/webgpu';
import { color, float, instancedBufferAttribute, sin, time, uniform, vec3 } from 'three/tsl';
import type Node from 'three/src/nodes/core/Node.js';
import type { Edge } from '../../domain/course/network';
import { merge } from '../core/geometry-utils';
import { buildCelestialCabin } from './cabins/cabin';
import { asColor, disc, galaxyFloorMaterial, glowMaterial, goldMaterial, starGeometry, tinted, tubes } from './cabins/celestial';
import { cosmicVeil } from './cabins/ride-envelope';
import { stardust } from './cabins/stardust';
import type { WorldLayout } from './world-layout';

/**
 * Le téléphérique à l'image (`lift.cable`) : à la gare du haut une rose des étoiles et son arche (rien au village),
 * le câble perlé de
 * lumières, ses pylônes coiffés d'étoiles et la cabine céleste (`cabins/cabin.ts`) qui emporte le cycliste et son vélo
 * en traînant une queue de comète. La cabine suit le cycliste : c'est le trajet qui la fait avancer (`Journey.liftAt`).
 */

/** Hauteur du câble au-dessus du plancher de la cabine, en m. */
export const CABLE_HEIGHT_M = 4.2;
/** Un pylône environ tous les `PYLON_M`, aucun à moins de `PYLON_END_M` d'une gare, en m. */
const PYLON_M = 480;
const PYLON_END_M = 160;
/** Points du câble tous les `STEP_M`, en m. */
const STEP_M = 40;
const CABIN_RADIUS_M = 2.5;
/** Sommet du dôme de la cabine, en m : la poulie le relie au câble. */
const APEX_M = 3.5;
const STATION_RADIUS_M = 5.2;
/** Rayon de l'arche des gares : elle passe au-dessus du câble. */
const ARCH_M = 5.4;
const PEARL_M = 14;
const PEARL_COLORS = [0xffe59a, 0x9fe8ff, 0xffa6e2, 0xc9b6ff];
/** Au-delà, le détail de la cabine ne se voit plus : elle n'est pas dessinée. */
const CABIN_SEEN_M = 900;
/** Au-delà, la gare du haut ne fait plus que quelques pixels : elle n'est pas dessinée. */
const STATION_SEEN_M = 2500;
/** Au-dessus de cette hauteur, pas de mât : le câble franchit la vallée d'une seule portée. */
const MAST_MAX_M = 60;

/** Où est la cabine : le plancher sous le cycliste, son cap, et de quel genre d'ascenseur il s'agit. */
export interface CabinPose {
  x: number;
  y: number;
  z: number;
  heading: number;
  /** Le cap au milieu du trajet, fixe : le ciel s'y oriente (`heading`, lissé, tourne en route). */
  line: number;
  /** Vrai pour un téléphérique ; sinon l'ascenseur céleste, qui a sa propre cabine (`cabins/sky-elevator.ts`). */
  cable: boolean;
  /** La part du trajet faite, de 0 à 1. */
  progress: number;
}

export interface CableCar {
  group: THREE.Group;
  /** `cabin` : la pose de la cabine pendant la descente ; sans elle, la cabine attend à la gare du haut. */
  update(dtS: number, cabin?: CabinPose, rider?: { x: number; z: number }): void;
}

/** Plancher de la cabine à l'abscisse `s` du câble, à l'image. */
export function cableFloor(layout: WorldLayout, line: Edge, s: number): THREE.Vector3 {
  const p = line.pointAt(s);
  return new THREE.Vector3(p.x, layout.y(line.altitudeAt(s), p.x, p.z), p.z);
}

/** Abscisses des pylônes, en m le long du câble (distance en plan depuis le départ, convertie en abscisse). */
export function pylonSpots(line: Edge): number[] {
  const total = Math.hypot(line.to.x - line.from.x, line.to.z - line.from.z);
  const count = Math.max(0, Math.round((total - 2 * PYLON_END_M) / PYLON_M));
  const out: number[] = [];
  for (let i = 0; i <= count; i++) {
    const d = PYLON_END_M + (count ? (i * (total - 2 * PYLON_END_M)) / count : (total - 2 * PYLON_END_M) / 2);
    // La cabine avance en `smoothstep` : on cherche l'abscisse qui tombe à cette distance en plan.
    let lo = 0;
    let hi = line.lengthM;
    for (let k = 0; k < 30; k++) {
      const mid = (lo + hi) / 2;
      const p = line.pointAt(mid);
      if (Math.hypot(p.x - line.from.x, p.z - line.from.z) < d) lo = mid;
      else hi = mid;
    }
    out.push(lo);
  }
  return out;
}

function buildLine(layout: WorldLayout, line: Edge): THREE.Group {
  const g = new THREE.Group();
  const n = Math.max(2, Math.ceil(Math.hypot(line.to.x - line.from.x, line.to.z - line.from.z) / STEP_M));
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    // Abscisses régulières en plan : l'inverse approché du `smoothstep` du trajet.
    const u = i / n;
    const t = 0.5 - Math.sin(Math.asin(1 - 2 * u) / 3);
    pts.push(cableFloor(layout, line, t * line.lengthM).add(new THREE.Vector3(0, CABLE_HEIGHT_M, 0)));
  }
  const path = new THREE.CurvePath<THREE.Vector3>();
  for (let i = 0; i < n; i++) path.add(new THREE.LineCurve3(pts[i]!, pts[i + 1]!));
  // Le câble est un fil de lumière pâle, les mâts d'un violet sourd : de l'acier noir barrait le ciel étoilé.
  const thread = new THREE.MeshBasicNodeMaterial();
  thread.colorNode = asColor(color(0xbfaef0));
  const steel = new THREE.MeshStandardNodeMaterial({ color: 0x6f64a8, roughness: 0.45 });
  const cable = new THREE.Mesh(new THREE.TubeGeometry(path, n * 2, 0.045, 4, false), thread);
  cable.frustumCulled = false;
  g.add(cable, pearls(path));

  const parts: THREE.BufferGeometry[] = [];
  const stars: THREE.BufferGeometry[] = [];
  for (const s of pylonSpots(line)) {
    const floor = cableFloor(layout, line, s);
    const top = floor.y + CABLE_HEIGHT_M;
    const foot = layout.groundY(floor.x, floor.z) - 1;
    const h = top - foot;
    if (h < 2 || h > MAST_MAX_M) continue;
    // Le mât est à côté de la cabine, et sa traverse porte le câble.
    const side = new THREE.Vector2(line.to.z - line.from.z, line.from.x - line.to.x).normalize().multiplyScalar(CABIN_RADIUS_M + 1.4);
    const yaw = Math.atan2(side.x, side.y);
    parts.push(new THREE.CylinderGeometry(0.35, 0.8, h, 6).translate(floor.x + side.x, foot + h / 2, floor.z + side.y));
    parts.push(new THREE.BoxGeometry(0.3, 0.3, side.length() + 0.6).rotateY(yaw).translate(floor.x + side.x / 2, top + 0.2, floor.z + side.y / 2));
    stars.push(tinted(starGeometry(8, 1.3, 0.4, 0.3).rotateY(yaw).translate(floor.x + side.x, top + 1.7, floor.z + side.y), 0xffe59a));
  }
  if (parts.length) {
    const pylons = new THREE.Mesh(merge(parts), steel);
    const tops = new THREE.Mesh(merge(stars), glowMaterial(1.4));
    g.add(pylons, tops);
  }
  return g;
}

/** Les perles de lumière du câble, une tous les `PEARL_M` : une vague les parcourt de la gare du haut vers le bas. */
function pearls(path: THREE.CurvePath<THREE.Vector3>): THREE.InstancedMesh {
  const length = path.getLength();
  const count = Math.floor(length / PEARL_M);
  const along = new Float32Array(count);
  const mat = new THREE.MeshBasicNodeMaterial();
  const at = instancedBufferAttribute(new THREE.InstancedBufferAttribute(along, 1), 'float') as unknown as Node<'float'>;
  const wave = sin(at.mul(0.11).sub(time.mul(5))).mul(0.5).add(0.5).pow(5);
  mat.colorNode = asColor(vec3(1, 1, 1).mul(float(0.75).add(wave.mul(1.2))));
  const mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.17), mat, count);
  const dummy = new THREE.Object3D();
  const tone = new THREE.Color();
  for (let i = 0; i < count; i++) {
    along[i] = i * PEARL_M;
    path.getPointAt((i + 0.5) / count, dummy.position);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, tone.setHex(PEARL_COLORS[i % PEARL_COLORS.length]!));
  }
  mesh.frustumCulled = false;
  return mesh;
}

/** Une gare : la rose des étoiles à fleur de chaussée, son liseré d'or et, au-dessus du câble, une arche étoilée. */
function station(layout: WorldLayout, node: Edge['from'], heading: number, gold: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(disc(STATION_RADIUS_M, 0.2), galaxyFloorMaterial(STATION_RADIUS_M, float(0), 0.1)));
  const curve = (r: number) => new THREE.CatmullRomCurve3(Array.from({ length: 17 }, (_, i) => new THREE.Vector3(Math.cos((i / 16) * Math.PI) * r, Math.sin((i / 16) * Math.PI) * r, 0)));
  const arch = tubes([curve(ARCH_M), curve(ARCH_M + 0.55)], 0.09, 40);
  arch.rotateY(Math.PI / 2 - heading);
  g.add(new THREE.Mesh(merge([new THREE.TorusGeometry(STATION_RADIUS_M, 0.14, 5, 48).rotateX(Math.PI / 2).translate(0, 0.08, 0), arch]), gold));
  const lights = [tinted(starGeometry(8, 0.9, 0.3, 0.2).translate(0, ARCH_M + 1.2, 0), 0xfff0b8)];
  for (let i = 1; i < 10; i++) {
    const a = (i / 10) * Math.PI;
    if (i === 5) continue;
    lights.push(tinted(starGeometry(4, 0.26, 0.08, 0.08).translate(Math.cos(a) * (ARCH_M + 0.27), Math.sin(a) * (ARCH_M + 0.27), 0), PEARL_COLORS[i % PEARL_COLORS.length]!));
  }
  g.add(new THREE.Mesh(merge(lights).rotateY(Math.PI / 2 - heading), glowMaterial(1.35)));
  // Au-dessus de l'asphalte du carrefour (posé 4 cm au-dessus de la route), sinon la rose disparaît dessous.
  g.position.set(node.x, layout.y(node.altitude, node.x, node.z) + 0.06, node.z);
  return g;
}

/** La cabine : la cabine céleste, pendue au câble par sa poulie, et sa queue de comète. */
function buildCabin(gold: THREE.Material) {
  const cabin = buildCelestialCabin({ radius: CABIN_RADIUS_M, apex: APEX_M, dust: 36 });
  const hanger = merge([
    new THREE.CylinderGeometry(0.07, 0.07, CABLE_HEIGHT_M - APEX_M, 6).translate(0, (CABLE_HEIGHT_M + APEX_M) / 2, 0),
    new THREE.TorusGeometry(0.26, 0.07, 6, 16).rotateY(Math.PI / 2).translate(0, CABLE_HEIGHT_M, 0),
  ]);
  cabin.group.add(new THREE.Mesh(hanger, gold));

  // La queue de comète : deux traînées derrière, de part et d'autre, qui remontent le long de la pente parcourue.
  const slope = uniform(0);
  const rush = uniform(0);
  // Chaque grain part du bord du plancher et s'éloigne en s'amenuisant : deux rubans de poussière.
  const tail = stardust({
    count: 180,
    seed: 41,
    place: (s) => {
      const life = time.mul(s.c.mul(0.12).add(0.22)).add(s.b).fract();
      const side = s.a.step(0.5).mul(2).sub(1);
      const back = life.mul(30).add(0.6);
      const sway = life.mul(11).add(time.mul(1.4)).add(side).sin().mul(life.mul(1.1));
      const spread = s.d.sub(0.5).mul(life.mul(1.8).add(0.2));
      return vec3(side.mul(life.mul(11).add(CABIN_RADIUS_M * 0.95)).add(sway).add(spread), back.mul(slope).add(spread.mul(0.6)).add(life.mul(2.5)).add(0.2), back.negate().add(0.6));
    },
    size: (s) => time.mul(s.c.mul(0.12).add(0.22)).add(s.b).fract().oneMinus().mul(s.d.mul(0.09).add(0.06)),
    glow: (s) => time.mul(s.c.mul(0.12).add(0.22)).add(s.b).fract().oneMinus().mul(rush),
  });
  tail.name = 'traîne';
  tail.visible = false;
  cabin.group.add(tail);
  return { ...cabin, tail, slope, rush };
}

export function buildCableCar(layout: WorldLayout): CableCar {
  const group = new THREE.Group();
  const line = layout.lifts.find((l) => l.def.lift!.cable);
  if (!line) return { group, update: () => {} };
  const gold = goldMaterial();
  const cabin = buildCabin(gold);
  const wait = cableFloor(layout, line, 0);
  const heading = Math.atan2(line.to.z - line.from.z, line.to.x - line.from.x);
  const park = () => {
    cabin.group.position.copy(wait);
    cabin.group.rotation.y = Math.PI / 2 - heading;
    cabin.tail.visible = false;
  };
  park();
  // Pas de gare en bas : le village est le départ de plusieurs parcours, rien ne s'y pose sur la route ni devant la porte du
  // garage. La cabine apporte son propre plancher.
  const top = station(layout, line.from, heading, gold);
  top.name = 'gare du haut';
  group.add(buildLine(layout, line), top, cabin.group);
  let done = 0;
  return {
    group,
    update(dtS, pose, rider) {
      if (pose) {
        cabin.group.position.set(pose.x, pose.y, pose.z);
        cabin.group.rotation.y = Math.PI / 2 - pose.heading;
        done = pose.progress;
        // La pente sous la cabine, pour que la traîne suive le câble d'où l'on vient.
        const s = pose.progress * line.lengthM;
        const [behind, ahead] = [cableFloor(layout, line, Math.max(0, s - 1)), cableFloor(layout, line, Math.min(line.lengthM, s + 1))];
        cabin.slope.value = (behind.y - ahead.y) / Math.max(1, Math.hypot(ahead.x - behind.x, ahead.z - behind.z));
        cabin.rush.value = cosmicVeil(pose.progress);
        cabin.tail.visible = cabin.rush.value > 0;
      } else {
        park();
        done = 0;
      }
      top.visible = !rider || Math.hypot(rider.x - line.from.x, rider.z - line.from.z) < STATION_SEEN_M;
      cabin.group.visible = !rider || !!pose || Math.hypot(rider.x - cabin.group.position.x, rider.z - cabin.group.position.z) < CABIN_SEEN_M;
      if (cabin.group.visible) cabin.update(dtS, done);
    },
  };
}
