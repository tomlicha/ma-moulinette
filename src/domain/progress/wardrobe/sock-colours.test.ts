import { describe, expect, it } from 'vitest';
import { sockAccent } from './sock-colours';

const sum = (c: number) => (c >> 16) + ((c >> 8) & 255) + (c & 255);

describe('sockAccent : le ton qui tranche, tiré de la couleur d’une chaussette', () => {
  it('sur une chaussette claire, il est foncé', () => {
    for (const colour of [0x5be3c9, 0xf3f6e8, 0xf2c230]) expect(sum(sockAccent(colour))).toBeLessThan(sum(colour) - 200);
  });

  it('sur une chaussette foncée, il est clair : il se lit aussi sur du noir', () => {
    for (const colour of [0x16181d, 0x0a8a3c, 0xd8342c]) expect(sum(sockAccent(colour))).toBeGreaterThan(sum(colour) + 200);
  });

  it('reste dans la teinte de la chaussette : sur une couleur claire, le ton foncé n’emprunte rien à une autre pièce', () => {
    for (const colour of [0x5be3c9, 0xf2c230, 0xf3f6e8]) {
      const accent = sockAccent(colour);
      for (const shift of [16, 8, 0]) expect(((accent >> shift) & 255) / ((colour >> shift) & 255)).toBeCloseTo(0.35, 1);
    }
  });
});
