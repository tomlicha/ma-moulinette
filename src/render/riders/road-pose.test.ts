import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { poseOnRoad, steerOf } from './road-pose';

const deg = (d: number) => (d * Math.PI) / 180;

describe('steerOf', () => {
  it('reste droit sans déport', () => expect(steerOf(0, 8)).toEqual({ yawRad: 0, leanRad: 0 }));

  it('s’oriente vers où il va et se penche un peu', () => {
    const s = steerOf(1.1, 8);
    expect(s.yawRad).toBeCloseTo(Math.atan2(1.1, 8));
    expect(s.leanRad).toBeCloseTo(0.088, 3);
    expect(steerOf(-1.1, 8).yawRad).toBeCloseTo(-s.yawRad);
  });

  it('reste mesuré : au plus 12° d’orientation et 6° d’inclinaison', () => {
    const s = steerOf(5, 4);
    expect(s.yawRad).toBeCloseTo(deg(12));
    expect(s.leanRad).toBeCloseTo(deg(6));
  });

  it('ne se met pas en travers à l’arrêt', () => expect(steerOf(0.5, 0).yawRad).toBeCloseTo(Math.atan2(0.5, 4)));
});

describe('poseOnRoad', () => {
  const pose = (driftMs: number, bankRad = 0) => {
    const o = new THREE.Object3D();
    poseOnRoad(o, { x: 3, y: 1, z: 5 }, 0, 0, bankRad, steerOf(driftMs, 8));
    return {
      position: o.position,
      front: new THREE.Vector3(0, 0, 1).applyQuaternion(o.quaternion),
      up: new THREE.Vector3(0, 1, 0).applyQuaternion(o.quaternion),
    };
  };

  it('se pose à sa place, dans l’axe de la route', () => {
    const { position, front, up } = pose(0);
    expect(position.toArray()).toEqual([3, 1, 5]);
    expect(front.x).toBeCloseTo(1);
    expect(up.y).toBeCloseTo(1);
  });

  it('en allant à gauche (−z pour un cap vers +x), il tourne et se penche à gauche', () => {
    const { front, up } = pose(1.1);
    expect(front.z).toBeLessThan(-0.1);
    expect(up.z).toBeLessThan(-0.05);
  });

  it('ajoute le dévers de la piste, qui penche aussi à gauche quand il est positif', () => {
    expect(pose(0, 0.3).up.z).toBeCloseTo(-Math.sin(0.3));
  });
});
