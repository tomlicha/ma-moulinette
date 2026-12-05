import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { mergeStatic } from './merge-static';

const mat = (color: number, roughness = 0.85) => new THREE.MeshStandardMaterial({ color, roughness, flatShading: true });
const box = (m: THREE.Material, x: number, cast = true) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m);
  mesh.position.x = x;
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  return mesh;
};
const meshes = (o: THREE.Object3D) => {
  const out: THREE.Mesh[] = [];
  o.traverse((c) => (c as THREE.Mesh).isMesh && out.push(c as THREE.Mesh));
  return out;
};

describe('fusion des volumes fixes', () => {
  it('réunit en un maillage les volumes qui ne diffèrent que par la couleur, chacun gardant la sienne et sa place', () => {
    const group = new THREE.Group();
    group.add(box(mat(0xff0000), -3), box(mat(0x0000ff), 3));
    const before = new THREE.Box3().setFromObject(group);
    mergeStatic(group);
    const [one, ...rest] = meshes(group);
    expect(rest).toHaveLength(0);
    expect(new THREE.Box3().setFromObject(group)).toEqual(before);
    const color = one!.geometry.getAttribute('color');
    const position = one!.geometry.getAttribute('position');
    for (let i = 0; i < color.count; i++) {
      const left = position.getX(i) < 0;
      expect([color.getX(i), color.getZ(i)]).toEqual(left ? [1, 0] : [0, 1]);
    }
    const m = one!.material as THREE.MeshStandardMaterial;
    expect([m.vertexColors, m.color.getHex(), m.roughness, m.flatShading]).toEqual([true, 0xffffff, 0.85, true]);
  });

  it('sépare ce que l’ombre ou la matière distingue', () => {
    const group = new THREE.Group();
    group.add(box(mat(1), 0), box(mat(1), 1), box(mat(1), 2, false), box(mat(1, 0.3), 3));
    mergeStatic(group);
    expect(meshes(group).map((m) => [m.castShadow, (m.material as THREE.MeshStandardMaterial).roughness]).sort()).toEqual([[false, 0.85], [true, 0.3], [true, 0.85]]);
  });

  it('suit les groupes imbriqués, sans toucher à ceux que l’on fait bouger ni aux plans peints', () => {
    const group = new THREE.Group();
    const inner = new THREE.Group();
    inner.position.set(0, 5, 0);
    inner.add(box(mat(1), 0));
    const moving = new THREE.Group();
    moving.add(box(mat(1), 0), box(mat(1), 1));
    const painted = box(new THREE.MeshStandardMaterial({ map: new THREE.Texture() }), 4);
    const dot = box(mat(1), 5);
    group.add(inner, moving, painted, dot, box(mat(1), 2));
    mergeStatic(group, [moving, dot]);
    expect(moving.children).toHaveLength(2);
    expect(painted.parent).toBe(group);
    expect(dot.parent).toBe(group);
    const merged = meshes(group).find((m) => (m.material as THREE.MeshStandardMaterial).vertexColors)!;
    merged.geometry.computeBoundingBox();
    expect(merged.geometry.boundingBox!.max.y).toBeCloseTo(5.5);
  });
});
