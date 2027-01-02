import { describe, expect, it } from 'vitest';
import type { Heightmap } from './heightmap';
import { packHeightmaps, unpackHeightmaps } from './heightmap-file';

const grid = (x0: number, cols: number, rows: number, alts: number[]): Heightmap => ({ x0, z0: -120.5, cellM: 12.5, cols, rows, alts });

describe('fichier de relief', () => {
  it('relit exactement ce qu’il a écrit, y compris avec des grilles de taille impaire', () => {
    const maps = [grid(-4400, 3, 3, [1, -36, 3564, 4, 5, 6, 7, 8, 9]), grid(10, 2, 1, [100, 200])];
    const bytes = packHeightmaps(maps);
    const back = unpackHeightmaps(bytes.buffer as ArrayBuffer);
    expect(back).toHaveLength(2);
    back.forEach((g, i) => {
      const { alts, ...rest } = maps[i]!;
      expect(g).toMatchObject(rest);
      expect(Array.from(g.alts)).toEqual(alts);
    });
  });

  it('refuse une altitude qui ne tient pas dans le format', () => {
    expect(() => packHeightmaps([grid(0, 1, 1, [12.5])])).toThrow(/hors format/);
    expect(() => packHeightmaps([grid(0, 1, 1, [40000])])).toThrow(/hors format/);
  });

  it('refuse une grille incomplète', () => {
    expect(() => packHeightmaps([grid(0, 2, 2, [1, 2, 3])])).toThrow(/incomplète/);
  });
});
