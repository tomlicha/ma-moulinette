import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { aroundSleeve, aroundTrunk, onTrunkSide, unwrapAround, type Bounds } from './decal-geometry';

const bounds = (): Bounds => ({ min: new THREE.Vector3(-0.2, -0.3, -0.1), max: new THREE.Vector3(0.2, 0.3, 0.1), centre: new THREE.Vector3() });
const tri = (...pts: [number, number, number][]) => pts.map((p) => new THREE.Vector3(...p));
const facing = (z: number) => [0, 1, 2].map(() => new THREE.Vector3(0, 0, z));

describe('projections des décalques', () => {
  it('ramène vers le même tour un triangle à cheval sur la couture', () => {
    expect(unwrapAround([0.98, 0.02, 0.99])).toEqual([0.98, 1.02, 0.99]);
    expect(unwrapAround([0.3, 0.4, 0.5])).toEqual([0.3, 0.4, 0.5]);
  });

  it('pourtour du tronc : de face au milieu, la ceinture en bas, le col en haut', () => {
    const uv = aroundTrunk(bounds())(tri([0, -0.3, 0.1], [0, 0, 0.1], [0, 0.3, 0.1]), facing(1))!;
    expect(uv.map((c) => c[0])).toEqual([0.5, 0.5, 0.5]);
    expect(uv.map((c) => c[1])).toEqual([0, 0.5, 1]);
  });

  it('devant : la gauche du cycliste est à droite ; le dos est inversé ; ce qui regarde ailleurs est écarté', () => {
    const t = tri([0.1, 0, 0.1], [0.1, 0, 0.1], [0.1, 0, 0.1]);
    expect(onTrunkSide(1)(bounds())(t, facing(1))![0]![0]).toBeCloseTo(0.75);
    expect(onTrunkSide(-1)(bounds())(t, facing(-1))![0]![0]).toBeCloseTo(0.25);
    expect(onTrunkSide(1)(bounds())(t, facing(-1))).toBeUndefined();
  });

  it('manche : l\'épaule en haut du dessin, la manche en bas ; la couture sous le bras, le milieu à l\'extérieur', () => {
    const b: Bounds = { min: new THREE.Vector3(-0.05, 0, -0.05), max: new THREE.Vector3(0.05, 0.1, 0.05), centre: new THREE.Vector3() };
    const project = aroundSleeve(new THREE.Vector3(-0.155, -0.07, 0.157))(b);
    const inner = project(tri([-0.03, 0, 0.03], [-0.03, 0.1, 0.03], [-0.03, 0.05, 0.03]), facing(1))!;
    expect(inner[0]![1]).toBe(1);
    expect(inner[1]![1]).toBe(0);
    const outer = project(tri([0.03, 0.05, -0.03], [0.03, 0.05, -0.03], [0.03, 0.05, -0.03]), facing(1))!;
    expect(outer[0]![0]).toBeCloseTo(0.5);
  });
});
