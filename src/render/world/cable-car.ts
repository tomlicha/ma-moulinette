import * as THREE from 'three/webgpu';
import type { Edge } from '../../domain/course/network';
import { merge } from '../core/geometry-utils';
import { PALETTE } from '../core/palette';
import type { WorldLayout } from './world-layout';

/**
 * Le téléphérique à l'image (`lift.cable`) : une plateforme à chaque gare, le câble porteur, ses pylônes plantés dans la
 * montagne et la cabine, ouverte, qui emporte le cycliste et son vélo. La cabine suit le cycliste : c'est le trajet qui
 * la fait avancer (`Journey.liftAt`).
 */

/** Hauteur du câble au-dessus du plancher de la cabine, en m. */
export const CABLE_HEIGHT_M = 4.2;
/** Un pylône environ tous les `PYLON_M`, aucun à moins de `PYLON_END_M` d'une gare, en m. */
const PYLON_M = 480;
const PYLON_END_M = 160;
/** Points du câble tous les `STEP_M`, en m. */
const STEP_M = 40;
const CABIN_HALF_M = 1.55;
/** Au-dessus de cette hauteur, pas de mât : le câble franchit la vallée d'une seule portée. */
const MAST_MAX_M = 60;

/** Où est la cabine : le plancher sous le cycliste, son cap, et de quel genre d'ascenseur il s'agit. */
export interface CabinPose {
  x: number;
  y: number;
  z: number;
  heading: number;
  /** Vrai pour un téléphérique ; sinon l'ascenseur céleste, qui a sa propre cabine (`sky-road.ts`). */
  cable: boolean;
}

export interface CableCar {
  group: THREE.Group;
  /** `cabin` : la pose de la cabine pendant la descente ; sans elle, la cabine attend à la gare du haut. */
  update(cabin?: CabinPose): void;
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

function buildLine(layout: WorldLayout, line: Edge, steel: THREE.Material): THREE.Group {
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
  const cable = new THREE.Mesh(new THREE.TubeGeometry(path, n * 2, 0.12, 4, false), steel);
  cable.frustumCulled = false;
  g.add(cable);

  const parts: THREE.BufferGeometry[] = [];
  for (const s of pylonSpots(line)) {
    const floor = cableFloor(layout, line, s);
    const top = floor.y + CABLE_HEIGHT_M;
    const foot = layout.groundY(floor.x, floor.z) - 1;
    const h = top - foot;
    if (h < 2 || h > MAST_MAX_M) continue;
    // Le mât est à côté de la cabine, et sa traverse porte le câble.
    const side = new THREE.Vector2(line.to.z - line.from.z, line.from.x - line.to.x).normalize().multiplyScalar(CABIN_HALF_M + 1.6);
    const yaw = Math.atan2(side.x, side.y);
    parts.push(new THREE.CylinderGeometry(0.35, 0.8, h, 6).translate(floor.x + side.x, foot + h / 2, floor.z + side.y));
    parts.push(new THREE.BoxGeometry(0.3, 0.3, side.length() + 0.6).rotateY(yaw).translate(floor.x + side.x / 2, top + 0.2, floor.z + side.y / 2));
  }
  if (parts.length) {
    const pylons = new THREE.Mesh(merge(parts), steel);
    pylons.frustumCulled = false;
    g.add(pylons);
  }
  return g;
}

/** Une gare : une plateforme ronde et son anneau, à fleur de chaussée. */
function station(layout: WorldLayout, node: Edge['from'], deck: THREE.Material, steel: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(5, 5.3, 0.2, 20), deck));
  g.add(new THREE.Mesh(new THREE.TorusGeometry(5.1, 0.12, 4, 28).rotateX(Math.PI / 2).translate(0, 0.12, 0), steel));
  g.position.set(node.x, layout.y(node.altitude, node.x, node.z) - 0.03, node.z);
  return g;
}

/** La cabine : plancher, quatre montants, toit et bras vers le câble. Ouverte : on voit la montagne. */
function buildCabin(deck: THREE.Material, steel: THREE.Material, roof: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const h = CABIN_HALF_M;
  g.add(new THREE.Mesh(new THREE.BoxGeometry(2 * h, 0.18, 2 * h).translate(0, -0.1, 0), deck));
  const frame: THREE.BufferGeometry[] = [];
  for (const sx of [-h, h]) {
    for (const sz of [-h, h]) frame.push(new THREE.BoxGeometry(0.09, 2.7, 0.09).translate(sx, 1.35, sz));
    frame.push(new THREE.BoxGeometry(0.06, 0.06, 2 * h).translate(sx, 1, 0)); // main courante
  }
  frame.push(new THREE.BoxGeometry(0.16, CABLE_HEIGHT_M - 2.7, 0.16).translate(0, 2.7 + (CABLE_HEIGHT_M - 2.7) / 2, 0));
  g.add(new THREE.Mesh(merge(frame), steel));
  g.add(new THREE.Mesh(new THREE.BoxGeometry(2 * h + 0.2, 0.22, 2 * h + 0.2).translate(0, 2.8, 0), roof));
  return g;
}

export function buildCableCar(layout: WorldLayout): CableCar {
  const group = new THREE.Group();
  const line = layout.lifts.find((l) => l.def.lift!.cable);
  if (!line) return { group, update: () => {} };
  const steel = new THREE.MeshStandardNodeMaterial({ color: PALETTE.gantry, roughness: 0.5 });
  const deck = new THREE.MeshStandardNodeMaterial({ color: 0x8a8f98, roughness: 0.8 });
  const roof = new THREE.MeshStandardNodeMaterial({ color: 0xc2410c, roughness: 0.6 });
  const cabin = buildCabin(deck, steel, roof);
  const wait = cableFloor(layout, line, 0);
  const waitYaw = Math.PI / 2 - line.headingAt(0);
  const park = () => {
    cabin.position.copy(wait);
    cabin.rotation.y = waitYaw;
  };
  park();
  group.add(buildLine(layout, line, steel), station(layout, line.from, deck, steel), station(layout, line.to, deck, steel), cabin);
  return {
    group,
    update(pose) {
      if (!pose) return park();
      cabin.position.set(pose.x, pose.y, pose.z);
      cabin.rotation.y = Math.PI / 2 - pose.heading;
    },
  };
}
