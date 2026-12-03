import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { NearField, splitByCell } from './near-field';

/** Un lot de `xs.length` cubes posés en (x, 0, 0), chacun de sa couleur. */
function lot(xs: number[]): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardNodeMaterial(), xs.length);
  m.frustumCulled = false;
  m.castShadow = true;
  xs.forEach((x, i) => {
    m.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0, 0));
    m.setColorAt(i, new THREE.Color(i / xs.length, 0, 0));
  });
  return m;
}

describe('splitByCell', () => {
  it('recoupe un lot par case, garde chaque instance, sa couleur et les ombres, et le rend élaguable', () => {
    const g = new THREE.Group();
    const m = lot([10, 20, 600, 610, 1300]);
    g.add(m);
    const tiles = splitByCell(m, 250);
    expect(tiles).toHaveLength(3);
    expect(g.children).toEqual(tiles); // l'original est remplacé
    expect(tiles.reduce((n, t) => n + t.count, 0)).toBe(5);
    for (const t of tiles) {
      expect(t.frustumCulled).toBe(true);
      expect(t.castShadow).toBe(true);
      expect(t.boundingSphere!.radius).toBeLessThan(20);
    }
    const far = tiles.find((t) => t.count === 1)!;
    expect(far.boundingSphere!.center.x).toBeCloseTo(1300);
    expect(far.getColorAt(0, new THREE.Color()).r).toBeCloseTo(4 / 5);
  });

  it('un lot tenant dans une case reste tel quel ; un lot vide est retiré', () => {
    const g = new THREE.Group();
    const one = lot([1, 2]);
    const empty = lot([5]);
    empty.count = 0;
    g.add(one, empty);
    expect(splitByCell(one)).toEqual([one]);
    expect(splitByCell(empty)).toEqual([]);
    expect(g.children).toEqual([one]);
  });
});

describe('NearField', () => {
  it('ne montre que ce qui est à portée, par objet ou par parent', () => {
    const root = new THREE.Group();
    root.add(lot([0, 1000]));
    const sign = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.1));
    sign.position.set(400, 0, 0);
    const pylons = new THREE.Group();
    pylons.userData.reachM = 2000;
    pylons.add(lot([1500]));
    root.add(sign, pylons);
    const field = new NearField();
    field.adopt(root, 300);
    expect(field.size).toBe(4);
    const visible = () => {
      const out: number[] = [];
      root.traverse((o) => {
        if (o.visible && (o as THREE.Mesh).isMesh) out.push(Math.round(new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()).x));
      });
      return out.sort((a, b) => a - b);
    };
    field.update(0, 0);
    expect(visible()).toEqual([0, 1500]);
    field.update(10, 0); // moins de 20 m : rien ne change
    field.update(500, 0);
    expect(visible()).toEqual([400, 1500]);
    field.update(800, 0);
    expect(visible()).toEqual([1000, 1500]);
  });

  it('laisse toujours affiché un grand maillage (un ruban de chaussée)', () => {
    const root = new THREE.Group();
    const ribbon = new THREE.Mesh(new THREE.BoxGeometry(5000, 1, 10));
    root.add(ribbon);
    const field = new NearField();
    field.adopt(root, 300);
    expect(field.size).toBe(0);
    field.update(9000, 9000);
    expect(ribbon.visible).toBe(true);
  });
});
