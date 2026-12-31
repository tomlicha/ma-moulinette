import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { handCurl } from './hand-curl';

/** Une « main » : trois points le long de l'os (y), tenus par lui seul. */
function hand(): { avatar: THREE.Group; mesh: THREE.SkinnedMesh } {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.02, 0, 0, 0.1, 0, 0, 0.16, 0], 3));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
  const bone = new THREE.Bone();
  bone.name = 'hand_r';
  const mesh = new THREE.SkinnedMesh(geometry);
  mesh.add(bone);
  mesh.bind(new THREE.Skeleton([bone], [new THREE.Matrix4()]), new THREE.Matrix4());
  const avatar = new THREE.Group();
  avatar.add(mesh);
  return { avatar, mesh };
}

const at = (mesh: THREE.SkinnedMesh, i: number) => mesh.getVertexPosition(i, new THREE.Vector3());

describe('la main qui se referme', () => {
  it('ouverte, elle ne bouge pas ; refermée, les doigts passent du côté de la paume, pas le poignet', () => {
    const { avatar, mesh } = hand();
    const curl = handCurl(avatar, 'hand_r', 1, 0.05);
    expect(at(mesh, 2).y).toBeCloseTo(0.16);
    curl(1);
    expect(at(mesh, 0).toArray()).toEqual([0, expect.closeTo(0.02), 0]);
    expect(at(mesh, 2).x).toBeGreaterThan(0.04);
    expect(at(mesh, 2).y).toBeLessThan(0.13);
    curl(0);
    expect(at(mesh, 2).x).toBeCloseTo(0);
  });

  it('les copies du personnage partagent la forme : elle n’est ajoutée qu’une fois', () => {
    const { avatar, mesh } = hand();
    handCurl(avatar, 'hand_r', 1, 0.05);
    handCurl(avatar, 'hand_r', 1, 0.05);
    expect(mesh.geometry.morphAttributes.position).toHaveLength(1);
  });
});
