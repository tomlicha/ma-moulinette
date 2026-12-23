import { describe, expect, it } from 'vitest';
import { PIECES } from '../../domain/progress/wardrobe/pieces';
import { partyText } from './level-party';

describe('la carte de la fête', () => {
  it('dit le niveau, et que la pièce se choisit à l’arrivée', () => {
    expect(partyText(5, PIECES.slice(0, 3))).toEqual({ title: 'Niveau 5 !', note: 'À choisir à l’arrivée' });
  });
  it('plus rien à gagner : le niveau seul', () => {
    expect(partyText(5, [])).toEqual({ title: 'Niveau 5 !', note: '' });
  });
});
