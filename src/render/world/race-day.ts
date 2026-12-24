import * as THREE from 'three/webgpu';
import { attribute } from 'three/tsl';
import { type Steps } from '../../shared/util/background';
import { crowdMeshes } from './crowd';
import { FINISH_LINE, raceDayPlan, type Spot, type Tinted } from './race-day-layout';
import { banner, finishArch, finishLine, flag, raceBarrier, tent } from './race-day-parts';
import { ASPHALT_LIFT_M, type WorldLayout } from './world-layout';

/**
 * Le jour de course à l'arrivée du circuit de Montréal : la fête posée d'après `race-day-layout.ts`, en un groupe qui
 * ne se dessine qu'autour de la ligne.
 */

/** Au-delà de cette distance à la ligne, rien n'est dessiné, en m. */
const REACH_M = 450;

export interface RaceDay {
  group: THREE.Group;
  /** Le cycliste est en (`x`, `z`). */
  update(x: number, z: number): void;
}

/** `glow` : part de sa propre couleur rendue, pour les teintes qui doivent rester franches à l'ombre. */
function material(glow = 0): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.8 });
  if (glow) m.emissiveNode = attribute<'vec3'>('color', 'vec3').mul(glow);
  return m;
}

function instances(name: string, geometry: THREE.BufferGeometry, spots: readonly (Spot | Tinted)[], glow = 0): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material(glow), spots.length);
  mesh.name = name;
  const m = new THREE.Matrix4();
  const turn = new THREE.Euler(0, 0, 0, 'YXZ');
  const q = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const color = new THREE.Color();
  spots.forEach((p, i) => {
    q.setFromEuler(turn.set(p.pitch, p.yaw, 0));
    mesh.setMatrixAt(i, m.compose(new THREE.Vector3(p.x, p.y, p.z), q, one));
    if ('color' in p) mesh.setColorAt(i, color.setHex(p.color));
  });
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

export function* buildRaceDay(layout: WorldLayout): Steps<RaceDay> {
  const plan = raceDayPlan(layout);
  yield;
  const group = new THREE.Group();
  group.name = 'jour-de-course';
  group.add(instances('race-barrier', raceBarrier(), plan.barriers), instances('race-banner', banner(), plan.banners, 0.2));
  group.add(instances('race-flag', flag(), plan.flags, 0.2));
  const tents = instances('race-tent', tent(), plan.tents, 0.1);
  tents.castShadow = true;
  group.add(tents);
  yield;
  const crowd = crowdMeshes(plan.people);
  for (const m of crowd) m.name = 'race-crowd';
  group.add(...crowd);

  const edge = layout.network.edges.get(FINISH_LINE.edge)!;
  const p = edge.pointAt(FINISH_LINE.s);
  const y = layout.y(edge.altitudeAt(FINISH_LINE.s), p.x, p.z);
  // `x` de l'arche et de la ligne en travers de la route.
  const yaw = Math.PI / 2 - edge.headingAt(FINISH_LINE.s);
  const across = (name: string, geometry: THREE.BufferGeometry, lift: number, glow: number) => {
    const mesh = new THREE.Mesh(geometry, material(glow));
    mesh.name = name;
    mesh.position.set(p.x, y + lift, p.z);
    mesh.rotation.y = yaw;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  across('race-arch', finishArch(), 0, 0.25).castShadow = true;
  across('race-line', finishLine(), ASPHALT_LIFT_M + 0.012, 0.15);

  return {
    group,
    update(x, z) {
      group.visible = Math.hypot(x - p.x, z - p.z) < REACH_M;
    },
  };
}
