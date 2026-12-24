import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { banner, finishArch, finishLine, flag, raceBarrier, tent } from './race-day-parts';
import { ROAD_HALF } from './world-layout';

const boxOf = (g: THREE.BufferGeometry) => {
  g.computeBoundingBox();
  return g.boundingBox!;
};
const triangles = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;

describe('les formes du jour de course', () => {
  it('une barrière basse et légère : on en pose des centaines', () => {
    const g = raceBarrier();
    const b = boxOf(g);
    expect(b.max.y).toBeCloseTo(1.05, 1);
    expect(b.max.z - b.min.z).toBeLessThan(2.3);
    expect(triangles(g)).toBeLessThanOrEqual(110);
  });

  it('une banderole devant la barrière, côté chaussée (+x), à la couleur de son instance', () => {
    const g = banner();
    const b = boxOf(g);
    expect(b.min.x).toBeGreaterThan(0.02);
    expect(b.max.y).toBeLessThan(1.05);
    expect(triangles(g)).toBeLessThanOrEqual(24);
  });

  it('une oriflamme plus haute que le public, une tente à hauteur de tête', () => {
    expect(boxOf(flag()).max.y).toBeGreaterThan(3);
    const b = boxOf(tent());
    expect(b.max.y).toBeGreaterThan(2.6);
    expect(b.max.x - b.min.x).toBeGreaterThan(2);
    expect(triangles(tent())).toBeLessThanOrEqual(80);
  });

  it('une arche qui enjambe la chaussée sans la toucher', () => {
    const g = finishArch();
    const at = g.getAttribute('position');
    for (let i = 0; i < at.count; i++) if (at.getY(i) < 4) expect(Math.abs(at.getX(i))).toBeGreaterThan(ROAD_HALF + 0.8);
    expect(boxOf(g).max.y).toBeGreaterThan(5);
    // Des lettres des deux côtés.
    expect(boxOf(g).min.z).toBeLessThan(-0.15);
    expect(boxOf(g).max.z).toBeGreaterThan(0.15);
  });

  it('une ligne à damier sur toute la chaussée, à plat', () => {
    const b = boxOf(finishLine());
    expect(b.max.x).toBeCloseTo(ROAD_HALF, 1);
    expect(b.min.x).toBeCloseTo(-ROAD_HALF, 1);
    expect(b.max.y - b.min.y).toBeLessThan(0.01);
    expect(b.max.z - b.min.z).toBeCloseTo(0.9, 1);
  });
});
