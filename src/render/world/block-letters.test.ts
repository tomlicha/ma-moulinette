import { describe, expect, it } from 'vitest';
import { blockText } from './block-letters';

const at = (cells: readonly (readonly [number, number])[], col: number, row: number) => cells.some(([c, r]) => c === col && r === row);

describe('les lettres carrées des enseignes', () => {
  it('écrit chaque mot sur cinq rangées, une colonne vide entre les lettres', () => {
    const { cells, width } = blockText('AT');
    expect(width).toBe(7);
    expect(cells.every(([c, r]) => c >= 0 && c < 7 && r >= 0 && r < 5)).toBe(true);
    expect(cells.some(([c]) => c === 3)).toBe(false);
    expect(at(cells, 5, 4)).toBe(true); // le pied du T
  });

  it('sait les mots des rues de Montréal et de l’arrivée', () => {
    for (const word of ['ARRÊT', 'DÉPANNEUR', 'CAFÉ', 'RESTO', 'ARRIVÉE']) {
      const { cells, width } = blockText(word);
      expect(width, word).toBe(word.length * 4 - 1);
      expect(cells.length, word).toBeGreaterThan(word.length * 7);
    }
  });

  it('pose les accents au-dessus de leur lettre', () => {
    for (const [word, col] of [['É', 0], ['Ê', 0]] as const) {
      const above = blockText(word).cells.filter(([, r]) => r < 0);
      expect(above.length, word).toBeGreaterThan(0);
      expect(above.every(([c]) => c >= col && c < 3)).toBe(true);
    }
  });

  it('refuse une lettre qu’il ne sait pas écrire', () => {
    expect(() => blockText('Ω')).toThrow();
  });
});
