import { describe, expect, it } from 'vitest';
import { PIECES, pieceById } from '../../domain/progress/wardrobe/pieces';
import { sockArt, sockDesign } from './piece-art-sock';
import { tileArt } from './piece-tile-art';

describe('la chaussette, présentée comme en boutique', () => {
  it('chaque modèle a son motif : le nom sur les unies, un bandeau sur les éditions spéciales, le pied aéro sur la vert et blanc', () => {
    expect(sockDesign(undefined)).toBe('wordmark');
    expect(sockDesign('chaussettes-erable')).toBe('band');
    expect(sockDesign('chaussettes-vertes')).toBe('aero');
    expect(sockArt('#5be3c9', 'wordmark')).toContain('MOULINETTE');
    expect(sockArt('#5be3c9', 'band')).not.toContain('MOULINETTE');
  });

  it('un motif désigne une chaussette du catalogue', () => {
    for (const id of ['chaussettes-erable', 'chaussettes-edelweiss', 'chaussettes-vertes']) expect(pieceById(id)?.slot).toBe('sock');
  });

  it('deux dessins d’une page ne se partagent aucun identifiant', () => {
    const ids = [...`${sockArt('#5be3c9')}${sockArt('#5be3c9')}`.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('la case d’une chaussette garde le reflet d’une maille métallique', () => {
    const piece = { ...PIECES.find((p) => p.slot === 'sock')!, paint: { sock: { color: 0x5be3c9, metalness: 0.8 } } };
    expect(tileArt('sock', piece)).toMatch(/<path d="[^"]+" fill="url\(#pt\d+\)"\/>/);
  });
});
