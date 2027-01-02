import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { SOCK_ACCENT, SOCK_BODY, SOCK_SHADE, sockGeometry } from './generic-sock';

describe('sockGeometry : une chaussette générique', () => {
  const g = sockGeometry();
  const box = new THREE.Box3().setFromBufferAttribute(g.getAttribute('position') as THREE.BufferAttribute);

  it('une jambe debout et un pied vers l’avant (+Z), posés sur le sol', () => {
    const size = box.getSize(new THREE.Vector3());
    expect(size.y).toBeGreaterThan(0.23);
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

  it('a des normales unitaires et un index', () => {
    const n = g.getAttribute('normal');
    const v = new THREE.Vector3();
    for (let i = 0; i < n.count; i++) expect(v.fromBufferAttribute(n, i).length()).toBeCloseTo(1, 3);
    expect(g.getIndex()!.count).toBeGreaterThan(300);
  });

  it('a les proportions d’une chaussette de cycliste : jambe haute, cheville resserrée, talon qui ressort', () => {
    const p = g.getAttribute('position');
    /** L'arrière et l'avant de la coupe à la hauteur `y`. */
    const slice = (y: number) => {
      let back = Infinity;
      let front = -Infinity;
      for (let i = 0; i < p.count; i++)
        if (Math.abs(p.getY(i) - y) < 0.004) {
          back = Math.min(back, p.getZ(i));
          front = Math.max(front, p.getZ(i));
        }
      return { back, depth: front - back };
    };
    const size = box.getSize(new THREE.Vector3());
    expect(size.z / size.y).toBeGreaterThan(0.75);
    expect(size.z / size.y).toBeLessThan(1);
    expect(size.x / size.y).toBeLessThan(0.4);
    const top = slice(0.235).depth;
    expect(slice(0.13).depth).toBeLessThan(top * 0.85);
    expect(slice(0.079).back).toBeLessThan(slice(0.13).back - 0.012);
  });

  it('se peint en trois groupes, qui couvrent toutes les faces : la maille, le ton qui tranche, le ton en retrait', () => {
    expect(g.groups.map((x) => x.materialIndex)).toEqual([SOCK_BODY, SOCK_ACCENT, SOCK_SHADE]);
    expect(g.groups.reduce((n, x) => n + x.count, 0)).toBe(g.getIndex()!.count);
    for (const group of g.groups) expect(group.count).toBeGreaterThan(300);
  });

  it('a son ouverture creuse : une paroi à l’intérieur du revers, tournée vers l’axe', () => {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    let inward = 0;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.22 && p.getX(i) > 0.03 && n.getX(i) < -0.8) inward++;
    expect(inward).toBeGreaterThan(10);
  });
});
