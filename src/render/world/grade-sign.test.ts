import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { gradeSign, gradeSignText, STELE_BASE_M, STELE_H, STELE_W } from './grade-sign';

describe('panneau de pente', () => {
  const build = () => gradeSign(6, 6200, new THREE.MeshStandardNodeMaterial());

  it('donne la pente sans signe et la longueur en kilomètres', () => {
    expect(gradeSignText(-7.2, 3610)).toEqual({ pct: '7', length: '3,6 km' });
  });

  it('est une stèle haute, posée un peu au-dessus de la route, son pied jusque sous elle', () => {
    const box = new THREE.Box3().setFromObject(build());
    expect(box.max.x - box.min.x).toBeCloseTo(STELE_W, 2);
    expect(box.max.y).toBeCloseTo(STELE_BASE_M + STELE_H, 2);
    expect(box.min.y).toBeLessThan(-0.3);
  });

  it('étale la planche sur toute la face', () => {
    const front = build().children.find((c) => (c as THREE.Mesh).geometry.type === 'ShapeGeometry') as THREE.Mesh;
    const uv = front.geometry.getAttribute('uv');
    const all = Array.from({ length: uv.count }, (_, i) => [uv.getX(i), uv.getY(i)]).flat();
    expect(Math.min(...all)).toBeCloseTo(0, 2);
    expect(Math.max(...all)).toBeCloseTo(1, 2);
  });
});
