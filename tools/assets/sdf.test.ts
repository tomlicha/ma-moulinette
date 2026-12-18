import { describe, expect, it } from 'vitest';
import { largestPiece } from './sdf.ts';

describe('largestPiece', () => {
  it('ne garde que le plus grand morceau d’un maillage : les îlots détachés disparaissent', () => {
    // Deux triangles qui se touchent (0-1-2, 1-2-3) et un triangle isolé (4-5-6).
    const kept = largestPiece(new Uint32Array([0, 1, 2, 1, 2, 3, 4, 5, 6]));
    expect([...kept]).toEqual([0, 1, 2, 1, 2, 3]);
  });

  it('laisse intact un maillage d’un seul morceau', () => {
    const one = new Uint32Array([0, 1, 2, 2, 3, 0]);
    expect([...largestPiece(one)]).toEqual([...one]);
  });
});
