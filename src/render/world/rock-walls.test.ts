import { describe, expect, it } from 'vitest';
import { wallVertices } from './rock-walls';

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
});
