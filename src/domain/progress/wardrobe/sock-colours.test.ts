import { describe, expect, it } from 'vitest';
import { sockColours } from './sock-colours';

const sum = (c: number) => (c >> 16) + ((c >> 8) & 255) + (c & 255);

describe('sockColours : les deux tons tirés de la couleur d’une chaussette', () => {
  it('sur une chaussette claire, talon et pointe sont foncés', () => {
    for (const colour of [0x5be3c9, 0xf3f6e8, 0xf2c230]) expect(sum(sockColours(colour).accent)).toBeLessThan(sum(colour) - 200);
  });

  it('sur une chaussette foncée, ils sont clairs : ils se lisent aussi sur du noir', () => {
    for (const colour of [0x16181d, 0x0a8a3c, 0xd8342c]) expect(sum(sockColours(colour).accent)).toBeGreaterThan(sum(colour) + 200);
  });

  it('le ton en retrait reste proche de la couleur', () => {
    for (const colour of [0x5be3c9, 0x16181d]) {
      const { accent, shade } = sockColours(colour);
      expect(shade).not.toBe(colour);
      expect(Math.abs(sum(shade) - sum(colour))).toBeLessThan(Math.abs(sum(accent) - sum(colour)) / 2);
    }
  });
});
