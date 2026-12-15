import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { sockGeometry } from './generic-sock';

describe('sockGeometry : une chaussette générique', () => {
  const g = sockGeometry();
  const box = new THREE.Box3().setFromBufferAttribute(g.getAttribute('position') as THREE.BufferAttribute);

  it('une jambe debout et un pied vers l’avant (+Z), posés sur le sol', () => {
    const size = box.getSize(new THREE.Vector3());
    expect(size.y).toBeGreaterThan(0.25);
    expect(size.z).toBeGreaterThan(0.18);
    expect(box.min.y).toBeGreaterThanOrEqual(-0.001);
    expect(box.max.z).toBeGreaterThan(0.15);
  });

  it('le bout est fermé : ses derniers sommets se rejoignent', () => {
    const p = g.getAttribute('position');
    const last = new THREE.Vector3().fromBufferAttribute(p, p.count - 1);
    const lastRing = new THREE.Vector3().fromBufferAttribute(p, p.count - 2);
    expect(last.distanceTo(lastRing)).toBeLessThan(0.005);
  });

  it('a des normales et un index', () => {
    expect(g.getAttribute('normal')).toBeDefined();
    expect(g.getIndex()!.count).toBeGreaterThan(300);
  });
});
