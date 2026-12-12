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

  it('dessine chaque modèle de lunettes à sa façon', () => {
    const glasses = PIECES.filter((p) => p.slot === 'glasses');
    expect(glasses).toHaveLength(3);
    expect(new Set(glasses.map(pieceArt)).size).toBe(3);
    for (const p of glasses) expect(pieceArt(p)).not.toContain('undefined');
  });
});

describe('« Sans lunettes »', () => {
  it('montre un écran barré : contour en pointillés et un trait en travers', () => {
    const none = PIECES.find((p) => p.id === 'sans-lunettes')!;
    const art = pieceArt(none);
    expect(art).toContain('stroke-dasharray');
    expect(art).toContain('M9 41 L39 7');
  });

  it('a la couleur crème, neutre : une paire de lunettes n’a pas de couleur à elle', () => {
    for (const p of PIECES.filter((q) => q.slot === 'glasses')) expect(pieceColour(p)).toBe('#f1e6d2');
  });
});
