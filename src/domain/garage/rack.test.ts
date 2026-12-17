import { describe, expect, it } from 'vitest';
import { PIECES } from '../progress/wardrobe/pieces';
import { rackColors } from './rack';

/** Une pièce par couleur de maillot : les deux combinaisons de triathlon ont le même blanc et ne pendent qu'une fois. */
const jerseys = PIECES.filter((p) => p.slot === 'jersey').filter((p, i, all) => all.findIndex((q) => q.paint.jersey?.color === p.paint.jersey?.color) === i);

describe('rackColors : les maillots pendus dans la penderie', () => {
  it('sans maillot à soi, celui d’origine', () => {
    expect(rackColors([])).toEqual([0x5be3c9]);
    expect(rackColors(PIECES.filter((p) => p.slot === 'helmet'))).toEqual([0x5be3c9]);
  });

  it('les couleurs des maillots possédés, dans l’ordre, quatre au plus', () => {
    const six = jerseys.slice(0, 6);
    expect(rackColors(six)).toEqual(six.slice(0, 4).map((p) => p.paint.jersey!.color));
  });

  it('deux maillots de la même couleur ne pendent qu’une fois', () => {
    const a = jerseys[0]!;
    const twin = { ...jerseys[1]!, id: 'jumeau', paint: { ...jerseys[1]!.paint, jersey: { color: a.paint.jersey!.color } } };
    expect(rackColors([a, twin])).toEqual([a.paint.jersey!.color]);
  });
});
