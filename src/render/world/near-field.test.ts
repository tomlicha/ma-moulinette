import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { NearField, splitByCell, splitByCellSteps } from './near-field';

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
  it('laisse entiers les lots que d’autres tiennent près du cycliste (`userData.nearby`)', () => {
    const root = new THREE.Group();
    const details = lot([10, 600]);
    details.userData.nearby = true;
    root.add(details);
    const field = new NearField();
    field.adopt(root, 100);
    expect(root.children).toEqual([details]);
    expect(field.size).toBe(0);
  });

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

describe('adoptSteps et splitByCellSteps', () => {
  /** Vide un générateur : le nombre de pauses et sa valeur. */
  function run<T>(steps: Generator<void, T>): { pauses: number; value: T } {
    let pauses = 0;
    let r = steps.next();
    while (!r.done) {
      pauses++;
      r = steps.next();
    }
    return { pauses, value: r.value };
  }

  /** Un lot de 5 000 cubes sur 2,5 km : une vingtaine de cases. */
  const big = () => lot(Array.from({ length: 5000 }, (_, i) => i * 0.5));

  it('recoupe un grand lot en rendant la main en chemin, comme la version d\'un bloc', () => {
    const [a, b] = [big(), big()];
    new THREE.Group().add(a);
    new THREE.Group().add(b);
    const { pauses, value } = run(splitByCellSteps(a, 250));
    const once = splitByCell(b, 250);
    expect(pauses).toBeGreaterThanOrEqual(5);
    expect(value.map((t) => t.count)).toEqual(once.map((t) => t.count));
    expect(value.map((t) => t.boundingSphere!.center.x)).toEqual(once.map((t) => t.boundingSphere!.center.x));
  });

  it('adopte le mobilier d\'un groupe en rendant la main entre ses maillages, avec les mêmes objets suivis', () => {
    const make = () => {
      const root = new THREE.Group();
      root.add(big(), big(), new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)));
      return root;
    };
    const [rootA, rootB] = [make(), make()];
    const a = new NearField();
    const b = new NearField();
    const { pauses } = run(a.adoptSteps(rootA, 300));
    b.adopt(rootB, 300);
    expect(pauses).toBeGreaterThanOrEqual(10);
    expect(a.size).toBe(b.size);
    a.update(100, 0);
    b.update(100, 0);
    const shown = (r: THREE.Object3D) => {
      const out: boolean[] = [];
      r.traverse((o) => out.push(o.visible));
      return out;
    };
    expect(shown(rootA)).toEqual(shown(rootB));
  });
});
