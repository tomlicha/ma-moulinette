import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { mergeSharedMaterial } from './merge-shared-material';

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
