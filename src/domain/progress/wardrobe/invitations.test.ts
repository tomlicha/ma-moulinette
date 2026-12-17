import { describe, expect, it } from 'vitest';
import { invitedPieces, SUIT_RIDERS } from './invitations';

describe('invitedPieces : la combinaison est à Tom et à Olive, sans condition', () => {
  it('les deux comptes l’ont d’emblée', () => {
    expect(invitedPieces(SUIT_RIDERS.tom)).toEqual(['combinaison-france']);
    expect(invitedPieces(SUIT_RIDERS.olive)).toEqual(['combinaison-france']);
  });

  it('pas pour un autre compte, ni sans compte', () => {
    expect(invitedPieces('un-troisieme-compte')).toEqual([]);
    expect(invitedPieces(undefined)).toEqual([]);
  });
});
