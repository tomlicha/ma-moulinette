import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { legsOf, SOCK_OF_SHIN } from './sock-print';

/** Un maillage à squelette réduit à ses jambes : chevilles à ±10 cm, genoux 40 cm au-dessus. */
function legged(): THREE.SkinnedMesh {
  const at: [string, number, number][] = [['foot_l', 0.1, 0.1], ['foot_r', -0.1, 0.1], ['shin_l', 0.1, 0.5], ['shin_r', -0.1, 0.5]];
  const bones = at.map(([name, x, y]) => {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.position.set(x, y, 0);
    bone.updateMatrixWorld(true);
    return bone;
  });
  const mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry());
  mesh.bind(new THREE.Skeleton(bones, bones.map((b) => b.matrixWorld.clone().invert())), new THREE.Matrix4());
  return mesh;
}

describe('le motif des chaussettes', () => {
  it('s’enroule autour de chaque tibia, de la cheville vers le genou', () => {
    const { ankleL, ankleR, axisL, axisR } = legsOf(legged());
    expect(ankleL.toArray()).toEqual([expect.closeTo(0.1), expect.closeTo(0.1), 0]);
    expect(ankleR.x).toBeCloseTo(-0.1);
    expect(axisL.y).toBeCloseTo(1);
    expect(axisR.y).toBeCloseTo(1);
  });

  it('monte d’une part du tibia, quelle que soit l’échelle du modèle', () => {
    expect(legsOf(legged()).height).toBeCloseTo(SOCK_OF_SHIN * 0.4);
    const small = legged();
    for (const inverse of small.skeleton.boneInverses) inverse.premultiply(new THREE.Matrix4()).multiply(new THREE.Matrix4().makeScale(2, 2, 2));
    expect(legsOf(small).height).toBeCloseTo(SOCK_OF_SHIN * 0.2);
  });

  it('ne s’imprime pas sur un modèle sans jambes (le vélo, les chaussures à part)', () => {
    const { ankleL, ankleR } = legsOf(new THREE.Mesh());
    expect(ankleL.y).toBeLessThan(-10);
    expect(ankleR.y).toBeLessThan(-10);
  });
});
