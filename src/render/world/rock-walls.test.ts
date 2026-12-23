import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { groupByRock, groupByRockSteps, wallVertices, wallVerticesSteps } from './rock-walls';

/** Grille de 4 × 1 mailles de 4 m, hauteur par colonne. */
function grid(heights: number[], cutCols: number[] = []) {
  const nx = heights.length - 1;
  const nz = 1;
  const pos = new Float32Array((nx + 1) * (nz + 1) * 3);
  const cut = new Float32Array((nx + 1) * (nz + 1));
  for (let b = 0; b <= nz; b++) {
    for (let a = 0; a <= nx; a++) {
      const v = b * (nx + 1) + a;
      pos.set([a * 4, heights[a]!, b * 4], v * 3);
      if (cutCols.includes(a)) cut[v] = 1;
    }
  }
  return { pos, nx, nz, cut, col: (w: Float32Array) => Array.from({ length: nx + 1 }, (_, a) => w[a]) };
}

describe('wallVertices', () => {
  it('marque les sommets des facettes de plus de 70°, et eux seuls', () => {
    const g = grid([0, 0, 0, 14, 14]); // une marche de 14 m sur 4 m : 74°
    expect(g.col(wallVertices(g.pos, g.nx, g.nz, g.cut))).toEqual([0, 0, 1, 1, 0]);
  });

  it('laisse en herbe un versant de 60°, sauf entre deux branches de lacet', () => {
    const g = grid([0, 0, 7, 7, 7]); // 60°
    expect(g.col(wallVertices(g.pos, g.nx, g.nz, g.cut))).toEqual([0, 0, 0, 0, 0]);
    const c = grid([0, 0, 7, 7, 7], [1, 2]);
    expect(c.col(wallVertices(c.pos, c.nx, c.nz, c.cut))).toEqual([0, 1, 1, 0, 0]);
  });

  it('ne compte pas en mur de lacet une facette dont un sommet est hors du talus', () => {
    const g = grid([0, 0, 7, 7, 7], [2]);
    expect(g.col(wallVertices(g.pos, g.nx, g.nz, g.cut))).toEqual([0, 0, 0, 0, 0]);
  });

  it('par étapes : le même résultat, avec des pauses sur une grande grille', () => {
    // 300 × 300 mailles, une paroi toutes les dix colonnes.
    const nx = 300;
    const nz = 300;
    const pos = new Float32Array((nx + 1) * (nz + 1) * 3);
    for (let b = 0; b <= nz; b++) for (let a = 0; a <= nx; a++) pos.set([a * 4, a % 10 < 5 ? 0 : 14, b * 4], (b * (nx + 1) + a) * 3);
    const cut = new Float32Array((nx + 1) * (nz + 1));
    const steps = wallVerticesSteps(pos, nx, nz, cut);
    let pauses = 0;
    let r = steps.next();
    while (!r.done) {
      pauses++;
      r = steps.next();
    }
    expect(pauses).toBeGreaterThanOrEqual(4);
    expect(Array.from(r.value)).toEqual(Array.from(wallVertices(pos, nx, nz, cut)));
  });
});

/** Une bande de quatre triangles sur six sommets, avec leurs attributs. */
function strip({ wild = [1, 1, 1, 1, 1, 1], wall = [0, 0, 0, 0, 0, 0], ny = [1, 1, 1, 1, 1, 1] }) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('wild', new THREE.BufferAttribute(new Float32Array(wild), 1));
  g.setAttribute('wall', new THREE.BufferAttribute(new Float32Array(wall), 1));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(ny.flatMap((y) => [0, y, 0])), 3));
  // Sommets 0-1-2 en bas, 3-4-5 en haut.
  g.setIndex([0, 3, 1, 1, 3, 4, 1, 4, 2, 2, 4, 5]);
  return g;
}

const indices = (g: THREE.BufferGeometry) => [...g.getIndex()!.array];

describe('groupByRock', () => {
  it('met à la fin, dans le groupe à roche, tout triangle dont un sommet est raide', () => {
    const g = strip({ ny: [0.9, 0.9, 0.5, 0.9, 0.9, 0.9] });
    expect(groupByRock(g, 0.75, 0.18)).toBe(6);
    expect(indices(g)).toEqual([0, 3, 1, 1, 3, 4, 1, 4, 2, 2, 4, 5]);
    expect(g.groups).toEqual([{ start: 0, count: 6, materialIndex: 0 }, { start: 6, count: 6, materialIndex: 1 }]);
  });

  it('range de même un triangle qui touche une paroi, même à plat', () => {
    const g = strip({ wall: [1, 0, 0, 0, 0, 0] });
    expect(groupByRock(g, 0.75, 0.18)).toBe(9);
    expect(indices(g).slice(9)).toEqual([0, 3, 1]);
  });

  it('laisse sans roche le pays inventé, si raide soit-il', () => {
    const g = strip({ wild: [0, 0, 0, 0, 0, 0], ny: [0.3, 0.3, 0.3, 0.3, 0.3, 0.3], wall: [1, 1, 1, 1, 1, 1] });
    expect(groupByRock(g, 0.75, 0.18)).toBe(12);
    expect(g.groups).toEqual([]);
  });

  it('ne pose aucun groupe quand tout est du même côté', () => {
    const flat = strip({});
    expect(groupByRock(flat, 0.75, 0.18)).toBe(12);
    const steep = strip({ ny: [0.3, 0.3, 0.3, 0.3, 0.3, 0.3] });
    expect(groupByRock(steep, 0.75, 0.18)).toBe(0);
    expect([...flat.groups, ...steep.groups]).toEqual([]);
  });
});

describe('groupByRockSteps', () => {
  /** Une grande nappe de `n` triangles, un sur trois en paroi sur une vraie montagne. */
  function sheet(n: number) {
    const g = new THREE.BufferGeometry();
    const v = n * 3;
    g.setAttribute('wild', new THREE.BufferAttribute(new Float32Array(v).fill(1), 1));
    g.setAttribute('wall', new THREE.BufferAttribute(Float32Array.from({ length: v }, (_, i) => (Math.floor(i / 3) % 3 === 0 ? 1 : 0)), 1));
    g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from({ length: v * 3 }, (_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setIndex(Array.from({ length: v }, (_, i) => i));
    return g;
  }

  it('rend la main pendant qu\'il parcourt une grande nappe, et range comme la version d\'un bloc', () => {
    const [a, b] = [sheet(100_000), sheet(100_000)];
    const steps = groupByRockSteps(a, 0.75, 0.18);
    let pauses = 0;
    let r = steps.next();
    while (!r.done) {
      pauses++;
      r = steps.next();
    }
    expect(pauses).toBeGreaterThanOrEqual(5);
    expect(r.value).toBe(groupByRock(b, 0.75, 0.18));
    expect([...a.getIndex()!.array]).toEqual([...b.getIndex()!.array]);
    expect(a.groups).toEqual(b.groups);
  });
});
