import { readFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { beforeAll, describe, expect, it } from 'vitest';
import type { GarageFrame } from '../../domain/garage/director';
import { v3, type BikeFit } from '../riders/rider-pose';
import { GarageRider } from './garage-rider';

/** Les pieds du personnage du garage sur le sol (y = 0), avec les vrais modèles. */
const FIT: BikeFit = { saddle: v3(0, 0.9666, -0.266), hoodL: v3(0.205, 0.892, 0.588), hoodR: v3(-0.205, 0.892, 0.588), bb: v3(0, 0.27, 0), crankLength: 0.1765, pedalHalfWidth: 0.104 };

const HOME: GarageFrame = { x: 0, z: 0, yaw: 0, speed: 0, turn: 0, act: 'idle', doorOpen: 0, board: { key: '', reveal: 1 }, events: [], busy: false, atHome: false, bike: { on: 'trainer' }, exitDoor: true, chase: 0, waitS: 0, grounded: 0, mount: 0, fit: null };

const load = async (name: string) => {
  const b = readFileSync(new URL(`../../assets/${name}.glb`, import.meta.url));
  const data = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  return (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(data, '')).scene;
};

/** Le point le plus bas de chaque pied (m), maillage déformé compris. */
function soles(r: GarageRider): { l: number; r: number } {
  const low = { l: Infinity, r: Infinity };
  const p = new THREE.Vector3();
  r.group.updateMatrixWorld(true);
  r.group.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    m.skeleton.update();
    const joint = m.geometry.getAttribute('skinIndex');
    for (let i = 0; i < m.geometry.getAttribute('position').count; i++) {
      const bone = m.skeleton.bones[joint.getX(i)]!.name;
      if (bone !== 'foot_l' && bone !== 'foot_r') continue;
      const side = bone === 'foot_l' ? 'l' : 'r';
      low[side] = Math.min(low[side], m.getVertexPosition(i, p).applyMatrix4(m.matrixWorld).y);
    }
  });
  return low;
}

describe.each(['garage', 'garage-f'])('les pieds de %s sur le sol du garage', (name) => {
  let model: THREE.Group;
  beforeAll(async () => {
    model = await load(name);
  }, 30_000);

  it.each<[string, Partial<GarageFrame>]>([
    ['adossé au mur', { atHome: true }],
    ['debout', {}],
    ['penché sur le vélo', { act: 'tend' }],
    ['au tableau', { act: 'write' }],
    ['au vestiaire', { act: 'model' }],
    ['en marchant', { speed: 1 }],
    ['en trottinant', { speed: 2 }],
  ])('%s, aucune semelle ne passe sous le sol, et il ne flotte pas', (_, over) => {
    const rider = new GarageRider(model, { fit: FIT, onTrainer: v3(0.1, 0, 1.06) });
    for (let i = 0; i < 150; i++) {
      rider.animate(1 / 30, { ...HOME, ...over });
      if (i < 60 || i % 3) continue;
      const low = soles(rider);
      expect(Math.min(low.l, low.r)).toBeGreaterThan(-0.002);
      if (!over.speed) expect(Math.min(low.l, low.r)).toBeLessThan(0.004);
      // Penché ou debout, les deux pieds restent posés à plat.
      if (!over.speed) expect(Math.max(low.l, low.r)).toBeLessThan(0.025);
    }
  });

  it('adossé bras croisés, la pointe du pied croisé touche le sol sans passer dessous', () => {
    const rider = new GarageRider(model, { fit: FIT, onTrainer: v3(0.1, 0, 1.06) });
    rider.animate(20, { ...HOME, atHome: true }); // passé à l'autre attitude
    const low = soles(rider);
    expect(low.l).toBeGreaterThan(-0.002);
    expect(low.l).toBeLessThan(0.004);
    expect(low.r).toBeGreaterThan(-0.002);
    expect(low.r).toBeLessThan(0.025);
  });
});
