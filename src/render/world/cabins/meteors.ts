import * as THREE from 'three/webgpu';
import { abs, attribute, color, exp, float, mix, smoothstep, uv, vec2 } from 'three/tsl';
import type Node from 'three/src/nodes/core/Node.js';

/**
 * Les étoiles filantes du ciel d'un trajet : rares, devant le cycliste. Chacune est un ruban de quatre sommets, replacé à
 * chaque image ; rien n'est calculé dans les pixels du reste du ciel.
 */

/** Période et décalage (s) de chacune. */
export const METEORS: { period: number; phase: number }[] = [
  { period: 7.3, phase: 1.2 },
  { period: 11.9, phase: 6.5 },
];
const LIFE_S = 1.3;
/** Au-delà de tout relief, comme les étoiles. */
const DOME_M = 14000;

export interface Meteor {
  /** Directions de la tête et du bout de la traîne. */
  head: THREE.Vector3;
  tail: THREE.Vector3;
  /** Éclat de 0 (éteinte) à 1. */
  burn: number;
}

const UP = new THREE.Vector3(0, 1, 0);
const hash = (x: number) => {
  const v = Math.sin(x) * 43758.5453;
  return v - Math.floor(v);
};

export function meteorAt(timeS: number, index: number, forward: THREE.Vector3, out: Meteor = { head: new THREE.Vector3(), tail: new THREE.Vector3(), burn: 0 }): Meteor {
  const { period, phase } = METEORS[index]!;
  const t = timeS + phase;
  const age = t - Math.floor(t / period) * period;
  const life = Math.min(1, age / LIFE_S);
  const seed = Math.floor(t / period) + index * 37.7;
  const h1 = hash(seed * 12.9898);
  const h2 = hash(seed * 78.233);
  const side = hash(seed * 37.719) > 0.5 ? 1 : -1;
  const right = new THREE.Vector3().crossVectors(forward, UP).normalize();
  const az = (h1 - 0.5) * 1.3;
  const el = h2 * 0.3 + 0.24;
  const start = forward.clone().multiplyScalar(Math.cos(az) * Math.cos(el)).addScaledVector(right, Math.sin(az) * Math.cos(el)).addScaledVector(UP, Math.sin(el));
  const way = right.multiplyScalar(side).addScaledVector(UP, -(h2 * 0.4 + 0.2));
  way.addScaledVector(start, -way.dot(start)).normalize();
  out.burn = age < LIFE_S ? Math.sin(life * Math.PI) : 0;
  const run = life * 0.42;
  out.head.copy(start).addScaledVector(way, run).normalize();
  out.tail.copy(start).addScaledVector(way, run - out.burn * 0.2 - 0.001).normalize();
  return out;
}

export interface Meteors {
  mesh: THREE.Mesh;
  /** Replace les rubans à l'instant `timeS`, devant `forward`. */
  update(timeS: number, forward: THREE.Vector3): void;
}

export function buildMeteors(veil: Node<'float'>): Meteors {
  const count = METEORS.length;
  const position = new THREE.BufferAttribute(new Float32Array(count * 12), 3).setUsage(THREE.DynamicDrawUsage);
  const burn = new THREE.BufferAttribute(new Float32Array(count * 4), 1).setUsage(THREE.DynamicDrawUsage);
  const uvs = new Float32Array(count * 8);
  const index: number[] = [];
  for (let i = 0; i < count; i++) {
    uvs.set([0, 0, 0, 1, 1, 0, 1, 1], i * 8);
    const v = i * 4;
    index.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('burn', burn);
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(index);

  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
  type M = THREE.MeshBasicNodeMaterial;
  const along = uv().x;
  const across = abs(uv().y.sub(0.5)).mul(2);
  // Une traîne qui s'amincit et s'efface, et une tête ronde.
  const trail = smoothstep(along.mul(0.55).add(0.1), 0, across).mul(along.mul(along));
  const head = exp(vec2(along.sub(0.95).mul(14), across.mul(1.6)).length().mul(-2.2));
  material.colorNode = mix(color(0x9fc8ff), color(0xfff6e0), smoothstep(0.55, 1, along)).mul(1.7) as unknown as NonNullable<M['colorNode']>;
  material.opacityNode = trail.add(head).mul(attribute('burn', 'float')).mul(veil).min(float(1)) as unknown as NonNullable<M['opacityNode']>;

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'étoiles filantes';
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;

  const m: Meteor = { head: new THREE.Vector3(), tail: new THREE.Vector3(), burn: 0 };
  const side = new THREE.Vector3();
  const corner = new THREE.Vector3();
  return {
    mesh,
    update(timeS, forward) {
      for (let i = 0; i < count; i++) {
        meteorAt(timeS, i, forward, m);
        side.subVectors(m.head, m.tail).cross(m.head).normalize();
        [m.tail, m.head].forEach((end, e) => {
          for (const [k, sign] of [-1, 1].entries()) {
            corner.copy(end).addScaledVector(side, sign * 0.006).multiplyScalar(DOME_M);
            position.setXYZ(i * 4 + e * 2 + k, corner.x, corner.y, corner.z);
            burn.setX(i * 4 + e * 2 + k, m.burn);
          }
        });
      }
      position.needsUpdate = true;
      burn.needsUpdate = true;
    },
  };
}
