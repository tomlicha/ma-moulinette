import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { LATENT_LOT } from '../core/precompile';
import { GroundedInstances } from './grounded-instances';

function houses(xs: number[]) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), xs.length);
  xs.forEach((x, i) => {
    mesh.setMatrixAt(i, new THREE.Matrix4().setPosition(x, 0, 0));
    mesh.setColorAt(i, new THREE.Color(i / 10, 0, 0));
  });
  return mesh;
}

const shown = (m: THREE.InstancedMesh) => Array.from({ length: m.count }, (_, i) => (m.instanceMatrix.array as Float32Array)[i * 16 + 12]);

describe('instances posées sur le sol dessiné', () => {
  it('n’affiche que celles dont le sol est dessiné, et les rend quand il arrive', () => {
    const mesh = houses([10, 2000, 20]);
    const grounded = new GroundedInstances([mesh]);
    const ground = { revision: 1, reach: 100, covers(x: number) { return x < this.reach; } };
    grounded.update(ground);
    expect(shown(mesh)).toEqual([10, 20]);
    expect((mesh.instanceColor!.array as Float32Array)[3]).toBeCloseTo(0.2);
    ground.reach = 5000;
    ground.revision++;
    grounded.update(ground);
    expect(shown(mesh)).toEqual([10, 2000, 20]);
  });

  it('cache le lot tant que son sol n’est pas dessiné, marqué latent', () => {
    const mesh = houses([10, 20]);
    const grounded = new GroundedInstances([mesh]);
    expect(mesh.userData[LATENT_LOT]).toBe(true);
    const ground = { revision: 1, reach: 0, covers(x: number) { return x < this.reach; } };
    grounded.update(ground);
    expect(mesh.count).toBe(0);
    expect(mesh.visible).toBe(false);
    ground.reach = 100;
    ground.revision++;
    grounded.update(ground);
    expect(mesh.visible).toBe(true);
  });
});
