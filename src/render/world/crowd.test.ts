import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { crowdMeshes, SHIRTS, type Person } from './crowd';

const person = (cheer: boolean, x: number): Person => ({ x, y: 0, z: 0, yaw: 0, cheer, shirt: SHIRTS[0]!, scale: 1, phase: 0.5 });

describe('le public', () => {
  it('dessine les corps bras baissés, les corps qui acclament et toutes les têtes', () => {
    const meshes = crowdMeshes([person(false, 0), person(true, 1), person(true, 2)]) as THREE.InstancedMesh[];
    expect(meshes.map((m) => m.count)).toEqual([1, 2, 3]);
  });

  it('ne dessine rien sans personne', () => {
    expect(crowdMeshes([])).toEqual([]);
  });
});
