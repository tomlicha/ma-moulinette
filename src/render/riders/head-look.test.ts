import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { HeadLook, lookYaw } from './head-look';
import { SKELETON } from './rider-pose';

const deg = (d: number) => (d * Math.PI) / 180;

/** Un squelette dont les os du buste sont inclinés, comme en selle. */
function skeleton() {
  const bones = SKELETON.map(() => new THREE.Object3D());
  SKELETON.forEach((b, i) => {
    const parent = SKELETON.findIndex((p) => p.bone === b.parent);
    if (parent >= 0) bones[parent]!.add(bones[i]!);
  });
  bones[0]!.rotation.x = deg(60);
  return { bones, head: bones[SKELETON.findIndex((b) => b.bone === 'head')]! };
}

/** De combien la tête a tourné, vue de l'avatar : où partent son nez et son sommet. */
function turned(yaw: number, lean: number) {
  const { bones, head } = skeleton();
  bones[0]!.updateMatrixWorld(true);
  const before = head.getWorldQuaternion(new THREE.Quaternion()).invert();
  const look = new HeadLook();
  look.step(yaw, lean, 10);
  look.apply(bones);
  bones[0]!.updateMatrixWorld(true);
  const change = head.getWorldQuaternion(new THREE.Quaternion()).multiply(before);
  return { nose: new THREE.Vector3(0, 0, 1).applyQuaternion(change), top: new THREE.Vector3(0, 1, 0).applyQuaternion(change) };
}

describe('lookYaw', () => {
  it('regarde du côté où la route tourne, sans se dévisser le cou', () => {
    expect(lookYaw(deg(20))).toBeCloseTo(deg(-12));
    expect(lookYaw(deg(-180))).toBeCloseTo(deg(22));
  });
});

describe('HeadLook', () => {
  it('tourne la tête à gauche (+x) autour de la verticale, quel que soit le buste', () => {
    const { nose, top } = turned(deg(20), 0);
    expect(Math.atan2(nose.x, nose.z)).toBeCloseTo(deg(20));
    expect(top.y).toBeCloseTo(1);
  });

  it('redresse la tête à l’opposé de l’inclinaison du vélo', () => {
    // Le vélo penche à gauche : la tête revient vers la droite (−x).
    expect(turned(0, deg(10)).top.x).toBeCloseTo(-Math.sin(deg(7)));
  });

  it('ne touche à rien en ligne droite', () => expect(turned(0, 0).nose.z).toBeCloseTo(1));
});
