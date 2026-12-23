import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { mergeSharedMaterial, mergeSharedMaterialSteps } from './merge-shared-material';

const quad = (x: number, y = 0, extra?: string) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([x, y, 0, x + 1, y, 0, x, y + 1, 0, x + 1, y + 1, 0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  if (extra) g.setAttribute(extra, new THREE.Float32BufferAttribute([0, 0, 0, 0], 1));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  return g;
};
const mesh = (m: THREE.Material, g: THREE.BufferGeometry, receive = true) => {
  const out = new THREE.Mesh(g, m);
  out.receiveShadow = receive;
  return out;
};
const meshes = (o: THREE.Object3D) => o.children.filter((c): c is THREE.Mesh => (c as THREE.Mesh).isMesh);

describe('maillages qui partagent leur matière', () => {
  it('réunit en un seul maillage ceux qui ont la même matière, sommets et triangles conservés', () => {
    const m = new THREE.MeshStandardMaterial();
    const group = new THREE.Group();
    group.add(mesh(m, quad(0)), mesh(m, quad(5)), mesh(m, quad(9)));
    mergeSharedMaterial(group);
    const [one, ...rest] = meshes(group);
    expect(rest).toHaveLength(0);
    expect(one!.material).toBe(m);
    expect(one!.geometry.getAttribute('position').count).toBe(12);
    expect(one!.geometry.getIndex()!.count).toBe(18);
    const xs = Array.from({ length: 12 }, (_, i) => one!.geometry.getAttribute('position').getX(i));
    expect(Math.min(...xs)).toBe(0);
    expect(Math.max(...xs)).toBe(10);
  });

  it('garde à part les matières différentes, et ne touche pas ce qui est seul', () => {
    const a = new THREE.MeshStandardMaterial();
    const b = new THREE.MeshStandardMaterial();
    const group = new THREE.Group();
    const alone = mesh(b, quad(0));
    group.add(mesh(a, quad(0)), alone, mesh(a, quad(3)));
    mergeSharedMaterial(group);
    expect(meshes(group)).toHaveLength(2);
    expect(meshes(group).find((x) => x.material === b)).toBe(alone);
  });

  it('ne réunit pas ce qui reçoit l’ombre autrement ni ce qui n’a pas les mêmes attributs', () => {
    const m = new THREE.MeshStandardMaterial();
    const group = new THREE.Group();
    group.add(mesh(m, quad(0)), mesh(m, quad(2), false), mesh(m, quad(4, 0, 'roadUv')), mesh(m, quad(6, 0, 'roadUv')));
    mergeSharedMaterial(group);
    expect(meshes(group)).toHaveLength(3);
  });

  it('libère les géométries remplacées et garde la matière', () => {
    const m = new THREE.MeshStandardMaterial();
    const g1 = quad(0);
    let disposed = 0;
    g1.addEventListener('dispose', () => disposed++);
    const group = new THREE.Group();
    group.add(mesh(m, g1), mesh(m, quad(3)));
    mergeSharedMaterial(group);
    expect(disposed).toBe(1);
  });

  it('ne réunit pas ce qui est déplacé : ses sommets ne sont pas dans le repère du groupe', () => {
    const m = new THREE.MeshStandardMaterial();
    const moved = mesh(m, quad(0));
    moved.position.set(10, 0, 0); // matrice pas encore mise à jour
    const group = new THREE.Group();
    group.add(mesh(m, quad(0)), mesh(m, quad(3)), moved);
    mergeSharedMaterial(group);
    expect(meshes(group)).toHaveLength(2);
    expect(meshes(group).includes(moved)).toBe(true);
  });
});

describe('mergeSharedMaterialSteps : par tranches', () => {
  /** Une grille de `n` quads : 4 n sommets, 6 n indices. */
  const grid = (n: number, x0 = 0) => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 12);
    const nor = new Float32Array(n * 12);
    const index = new Uint32Array(n * 6);
    for (let i = 0; i < n; i++) {
      pos.set([x0 + i, 0, 0, x0 + i + 1, 0, 0, x0 + i, 1, 0, x0 + i + 1, 1, 0], i * 12);
      nor.set([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], i * 12);
      index.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    return g;
  };
  const run = <T,>(steps: Generator<void, T, void>) => {
    let pauses = 0;
    for (;;) {
      const r = steps.next();
      if (r.done) return { pauses, value: r.value };
      pauses++;
    }
  };

  it('rend le même maillage que la version d’un bloc', () => {
    const m = new THREE.MeshStandardMaterial();
    const build = () => {
      const group = new THREE.Group();
      group.add(mesh(m, grid(40_000, 0)), mesh(m, grid(30_000, 50_000)));
      return group;
    };
    const whole = build();
    mergeSharedMaterial(whole);
    const sliced = build();
    run(mergeSharedMaterialSteps(sliced));
    const [a] = meshes(whole);
    const [b] = meshes(sliced);
    expect(b!.geometry.getAttribute('position').array).toEqual(a!.geometry.getAttribute('position').array);
    expect(b!.geometry.getAttribute('normal').array).toEqual(a!.geometry.getAttribute('normal').array);
    expect(Array.from(b!.geometry.getIndex()!.array)).toEqual(Array.from(a!.geometry.getIndex()!.array));
  });

  it('s’arrête en route sur un gros maillage : aucune tranche ne copie tout d’un coup', () => {
    const m = new THREE.MeshStandardMaterial();
    const group = new THREE.Group();
    group.add(mesh(m, grid(60_000, 0)), mesh(m, grid(60_000, 70_000)));
    const { pauses } = run(mergeSharedMaterialSteps(group));
    expect(meshes(group)).toHaveLength(1);
    expect(pauses).toBeGreaterThanOrEqual(8);
  });

  it('ne s’arrête presque pas quand il n’y a rien à réunir', () => {
    const group = new THREE.Group();
    group.add(mesh(new THREE.MeshStandardMaterial(), quad(0)), mesh(new THREE.MeshStandardMaterial(), quad(3)));
    expect(run(mergeSharedMaterialSteps(group)).pauses).toBeLessThanOrEqual(1);
  });
});
