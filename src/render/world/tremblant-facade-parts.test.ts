import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { FACADE_MESHES, facadeGeometry, meshOf, pignonGeometry, roofGeometry } from './tremblant-facade-parts';

const boxOf = (g: THREE.BufferGeometry) => {
  g.computeBoundingBox();
  return g.boundingBox!;
};
const triangles = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;
/** Le produit scalaire de la normale de chaque sommet avec `dir(x, y, z)`. */
const facing = (g: THREE.BufferGeometry, dir: (p: THREE.Vector3) => THREE.Vector3) => {
  const at = g.getAttribute('position');
  const n = g.getAttribute('normal');
  return Array.from({ length: at.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(n, i).dot(dir(new THREE.Vector3().fromBufferAttribute(at, i))));
};

describe('les formes des façades de Mont-Tremblant', () => {
  it('posent leurs pièces au pied, légères, à sommets colorés', () => {
    for (const mesh of FACADE_MESHES) {
      const g = facadeGeometry(mesh);
      expect(boxOf(g).min.y, mesh).toBeGreaterThan(-0.4);
      expect(boxOf(g).min.y, mesh).toBeLessThan(0.05);
      expect(g.getAttribute('color'), mesh).toBeDefined();
      // Les devantures, plus riches, sont rares ; les fenêtres, les volets et les boîtes se comptent par milliers.
      expect(triangles(g), mesh).toBeLessThanOrEqual(mesh.startsWith('shop') ? 400 : mesh === 'dormer' ? 60 : 30);
    }
  });

  it('dessinent toute pièce en boîte avec la même boîte unité', () => {
    for (const part of ['chimney', 'corner', 'plinth', 'path', 'porch', 'deck', 'post', 'porchRoof', 'cap'] as const) expect(meshOf(part)).toBe('box');
    expect(meshOf('shutter')).toBe('pane');
    const b = boxOf(facadeGeometry('box'));
    expect([b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z]).toEqual([-0.5, 0, -0.5, 0.5, 1, 0.5]);
  });

  it('coiffent le bâtiment de deux pans qui montent au faîte, le long de x', () => {
    const roof = roofGeometry();
    const b = boxOf(roof);
    expect([b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z]).toEqual([-0.5, 0, -0.5, 0.5, 1, 0.5]);
    for (const d of facing(roof, () => new THREE.Vector3(0, 1, 0))) expect(d).toBeGreaterThan(0);
  });

  it('ferment le faîte aux deux bouts par un pignon tourné vers l’extérieur', () => {
    const gable = pignonGeometry();
    expect(triangles(gable)).toBe(2);
    for (const d of facing(gable, (p) => new THREE.Vector3(Math.sign(p.x), 0, 0))) expect(d).toBeCloseTo(1);
  });
});
