import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { OBJECTS } from '../../domain/garage/layout';
import { GarageShoes } from './garage-shoes';

const model = () => {
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.14, 0.3).translate(0, 0.07, 0));
  group.add(mesh);
  return group;
};

describe('paire de chaussures du garage', () => {
  it('posée sur le paillasson, dans la zone qu’on touche, d’un seul maillage', () => {
    const { mesh } = new GarageShoes(model());
    mesh.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(mesh);
    expect(b.min.y).toBeCloseTo(0.015, 3);
    const zone = OBJECTS.shoes;
    expect(b.min.x).toBeGreaterThanOrEqual(zone.min[0]);
    expect(b.max.x).toBeLessThanOrEqual(zone.max[0]);
    expect(mesh.castShadow).toBe(false);
  });

  it('prend les couleurs de la tenue', () => {
    const shoes = new GarageShoes(model());
    expect(() => shoes.paint({ shoe: { color: 0xf2a71b } })).not.toThrow();
  });

  it('refuse un modèle vide', () => {
    expect(() => new GarageShoes(new THREE.Group())).toThrow();
  });
});
