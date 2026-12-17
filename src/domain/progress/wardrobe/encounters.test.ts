import { describe, expect, it } from 'vitest';
import { rideFixture } from '../ride-fixture';
import { MARIE_PIECE, metPieces } from './encounters';

const gifts = { 'marie-uid': [MARIE_PIECE] };

describe('metPieces : le maillot vert et blanc se gagne en croisant Marie', () => {
  it('en roulant le Col, dans un sens comme dans l’autre', () => {
    expect(metPieces([rideFixture(1, { roads: ['>vallee', '>col'] })])).toEqual([MARIE_PIECE]);
    expect(metPieces([rideFixture(1, { roads: ['<col'] })])).toEqual([MARIE_PIECE]);
  });

  it('en roulant en groupe avec le compte de Marie', () => {
    expect(metPieces([rideFixture(2, { companions: ['marie-uid'] })], gifts)).toEqual([MARIE_PIECE]);
  });

  it('pas sans rencontre : une autre route, d’autres compagnons, aucune sortie', () => {
    expect(metPieces([])).toEqual([]);
    expect(metPieces([rideFixture(1, { roads: ['>vallee'] })], gifts)).toEqual([]);
    expect(metPieces([rideFixture(2, { companions: ['quelquun'] })], gifts)).toEqual([]);
  });

  it('une sortie au trainer simulé ne compte pas, et la pièce n’est donnée qu’une fois', () => {
    expect(metPieces([rideFixture(1, { roads: ['>col'], simulated: true })])).toEqual([]);
    expect(metPieces([rideFixture(1, { roads: ['>col'] }), rideFixture(2, { roads: ['>col'], companions: ['marie-uid'] })], gifts)).toEqual([MARIE_PIECE]);
  });
});
