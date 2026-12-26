import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { drain } from '../../shared/util/background';
import { mulberry32 } from '../core/noise';
import { softenNormalsSteps } from './velodrome';

/** Les normales adoucies comme elles se calculaient avant la clé numérique : une chaîne par sommet. Lente, pour comparer. */
function referenceNormals(g: THREE.BufferGeometry, creaseDeg: number): Float32Array {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const tris = pos.count / 3;
  const face = new Float32Array(tris * 3);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let t = 0; t < tris; t++) {
    a.fromBufferAttribute(pos, t * 3);
    b.fromBufferAttribute(pos, t * 3 + 1).sub(a);
    c.fromBufferAttribute(pos, t * 3 + 2).sub(a);
    b.cross(c);
    face.set([b.x, b.y, b.z], t * 3);
  }
  const key = (i: number) => `${Math.round(pos.getX(i) * 1000)},${Math.round(pos.getY(i) * 1000)},${Math.round(pos.getZ(i) * 1000)}`;
  const at = new Map<string, number[]>();
  for (let i = 0; i < pos.count; i++) {
    const kk = key(i);
    const list = at.get(kk);
    if (list) list.push((i / 3) | 0);
    else at.set(kk, [(i / 3) | 0]);
  }
  const cos = Math.cos((creaseDeg * Math.PI) / 180);
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const own = (i / 3) | 0;
    const ol = Math.hypot(face[own * 3]!, face[own * 3 + 1]!, face[own * 3 + 2]!) || 1;
    let x = 0;
    let y = 0;
    let z = 0;
    for (const t of at.get(key(i))!) {
      const tl = Math.hypot(face[t * 3]!, face[t * 3 + 1]!, face[t * 3 + 2]!) || 1;
      const d = (face[t * 3]! * face[own * 3]! + face[t * 3 + 1]! * face[own * 3 + 1]! + face[t * 3 + 2]! * face[own * 3 + 2]!) / (tl * ol);
      if (d >= cos) {
        x += face[t * 3]!;
        y += face[t * 3 + 1]!;
        z += face[t * 3 + 2]!;
      }
    }
    const l = Math.hypot(x, y, z) || 1;
    out.set([x / l, y / l, z / l], i * 3);
  }
  return out;
}

/** Un terrain à facettes (deux triangles par case, des sommets partagés), bossu, avec un pli franc au milieu. */
function bumpy(): THREE.BufferGeometry {
  const rand = mulberry32(77);
  const n = 60;
  const h = (i: number, j: number) => Math.sin(i * 0.4) * Math.cos(j * 0.3) * 0.6 + (i > n / 2 ? 3 : 0) + rand() * 0.02;
  const heights = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => h(i, j)));
  const pos: number[] = [];
  const p = (i: number, j: number): number[] => [i * 1.37 - 40.001, heights[i]![j]!, j * 0.93 + 12.34];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) pos.push(...p(i, j), ...p(i + 1, j), ...p(i, j + 1), ...p(i + 1, j), ...p(i + 1, j + 1), ...p(i, j + 1));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

describe('normales adoucies du vélodrome', () => {
  it('donnent exactement celles de la recherche par chaîne, plis francs compris', () => {
    const g = bumpy();
    const expected = referenceNormals(g, 30);
    drain(softenNormalsSteps(g, 30));
    const got = g.getAttribute('normal').array as Float32Array;
    expect(got.length).toBe(expected.length);
    expect(Buffer.from(got.buffer).equals(Buffer.from(expected.buffer))).toBe(true);
    // Le pli (3 m) reste net : deux normales différentes sur ses sommets, pas une moyenne.
    expect(new Set(Array.from(got.slice(0, 3000), (v) => Math.round(v * 20))).size).toBeGreaterThan(3);
  });
});
