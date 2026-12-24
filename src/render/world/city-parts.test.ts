import { describe, expect, it } from 'vitest';
import type { PartName } from './city-layout';
import { DETAIL_PARTS, partGeometry } from './city-parts';

const ALL: PartName[] = ['wall', 'trim', 'windows', 'gable', 'door', 'stair', 'balcony'];
const tris = (p: PartName) => partGeometry(p).getAttribute('position').count / 3;
const box = (p: PartName) => {
  const g = partGeometry(p);
  g.computeBoundingBox();
  return g.boundingBox!;
};

describe('les pièces des façades', () => {
  it('ont position, normale et couleur', () => {
    for (const p of ALL) for (const n of ['position', 'normal', 'color']) expect(partGeometry(p).getAttribute(n), `${p} ${n}`).toBeDefined();
  });

  it('restent légères', () => {
    expect(tris('windows')).toBeLessThanOrEqual(12);
    expect(tris('door')).toBeLessThanOrEqual(40);
    expect(tris('stair')).toBeLessThanOrEqual(300);
    expect(tris('balcony')).toBeLessThanOrEqual(100);
  });

  it('dépassent peu du mur', () => {
    expect(box('windows').max.z).toBeLessThanOrEqual(0.1);
    expect(box('door').max.z).toBeLessThanOrEqual(0.15);
    expect(box('stair').max.z).toBeLessThanOrEqual(1.2);
    expect(box('stair').min.z).toBeGreaterThanOrEqual(0);
    expect(box('balcony').max.z).toBeLessThanOrEqual(0.9);
  });

  it('posent l’escalier au sol', () => {
    expect(box('stair').min.y).toBeCloseTo(0);
  });

  it('gardent l’escalier dans un logement de 6 m, porte à un quart', () => {
    const { min, max } = box('stair');
    expect(max.x - min.x).toBeLessThanOrEqual(3.61);
    expect(max.x).toBeLessThanOrEqual(3.01);
    expect(min.x).toBeGreaterThanOrEqual(-0.75);
  });

  it('ne dessinent de près que portes, escaliers et balcons', () => {
    expect([...DETAIL_PARTS].sort()).toEqual(['balcony', 'door', 'stair']);
  });
});
