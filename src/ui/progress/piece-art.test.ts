import { describe, expect, it } from 'vitest';
import { PIECES, SLOTS } from '../../domain/progress/wardrobe/pieces';
import { pieceArt, pieceColour } from './piece-art';

describe('le dessin d’une pièce', () => {
  it('existe pour chaque emplacement, à la couleur de la pièce', () => {
    for (const slot of SLOTS) {
      const piece = PIECES.find((p) => p.slot === slot)!;
      expect(pieceArt(piece), slot).toContain(pieceColour(piece));
      expect(pieceArt(piece), slot).not.toContain('undefined');
    }
  });
});
