import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { speedPlateGeometries, stopLineGeometry, stopSignGeometry } from './road-signs';

const boxOf = (g: THREE.BufferGeometry) => {
  g.computeBoundingBox();
  return g.boundingBox!;
};

/** Les sommets peints de la couleur `hex`. */
function painted(g: THREE.BufferGeometry, hex: number): number[] {
  const c = new THREE.Color(hex);
  const color = g.getAttribute('color');
  return Array.from({ length: color.count }, (_, i) => i).filter(
    (i) => Math.abs(color.getX(i) - c.r) < 1e-3 && Math.abs(color.getY(i) - c.g) < 1e-3 && Math.abs(color.getZ(i) - c.b) < 1e-3,
  );
}

describe('le panneau ARRÊT', () => {
  const g = stopSignGeometry();
  const at = g.getAttribute('position');

  it('est un octogone d’environ un mètre, le pied au sol, et reste léger', () => {
    const { min, max } = boxOf(g);
    expect(min.y).toBeCloseTo(0, 2);
    expect(max.z - min.z).toBeGreaterThan(0.85);
    expect(max.z - min.z).toBeLessThan(1.05);
    expect(at.count / 3).toBeLessThan(400);
  });

  it('cache son poteau derrière la plaque : rien ne traverse la face', () => {
    const post = painted(g, 0x9aa1ab);
    expect(post.length).toBeGreaterThan(0);
    for (const i of post) expect(at.getX(i)).toBeLessThanOrEqual(0);
  });

  it('écrit ARRÊT en grand, sur la seule face avant', () => {
    const letters = painted(g, 0xf4f2ec).filter((i) => at.getX(i) > 0.025);
    const z = letters.map((i) => at.getZ(i));
    const y = letters.map((i) => at.getY(i));
    expect(Math.max(...z) - Math.min(...z)).toBeGreaterThan(0.65);
    expect(Math.max(...y) - Math.min(...y)).toBeGreaterThan(0.27);
  });
});

describe('le panneau de vitesse', () => {
  const { face, back } = speedPlateGeometries();

  it('a sa face devant, son dos et son poteau derrière', () => {
    expect(boxOf(face).min.x).toBeGreaterThan(boxOf(back).max.x - 1e-6);
    expect(boxOf(back).min.y).toBeCloseTo(0, 2);
    const n = face.getAttribute('normal');
    for (let i = 0; i < n.count; i++) expect(n.getX(i)).toBeCloseTo(1, 5);
  });

  it('étale le dessin sur toute la face', () => {
    const uv = face.getAttribute('uv') as THREE.BufferAttribute;
    const u = Array.from({ length: uv.count }, (_, i) => uv.getX(i));
    expect(Math.min(...u)).toBeCloseTo(0, 5);
    expect(Math.max(...u)).toBeCloseTo(1, 5);
  });
});

describe('la ligne d’arrêt', () => {
  it('est une bande blanche à plat, de la largeur demandée le long de z', () => {
    const { min, max } = boxOf(stopLineGeometry(2.6));
    expect(max.z - min.z).toBeCloseTo(2.6, 5);
    expect(max.y - min.y).toBeLessThan(0.05);
  });
});
