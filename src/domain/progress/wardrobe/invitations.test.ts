import { describe, expect, it } from 'vitest';
import { rideFixture } from '../ride-fixture';
import { invitedPieces, SUIT_RIDERS } from './invitations';

const { tom, olive } = SUIT_RIDERS;
const withOlive = [rideFixture(23, { togetherS: 1800, companions: [olive] })];

describe('invitedPieces : la combinaison s’ouvre après une sortie de groupe de Tom avec Olive', () => {
  it('Tom l’a après avoir roulé avec Olive, et Olive après avoir roulé avec Tom', () => {
    expect(invitedPieces(withOlive, tom)).toEqual(['combinaison-france']);
    expect(invitedPieces([rideFixture(23, { togetherS: 600, companions: [tom] })], olive)).toEqual(['combinaison-france']);
  });

  it('pas sans cette sortie : seul, avec d’autres, ou avec soi-même', () => {
    expect(invitedPieces([], tom)).toEqual([]);
    expect(invitedPieces([rideFixture(1)], tom)).toEqual([]);
    expect(invitedPieces([rideFixture(18, { companions: ['quelquun-d-autre'] })], tom)).toEqual([]);
    expect(invitedPieces([rideFixture(19, { companions: [tom] })], tom)).toEqual([]);
  });

  it('pas pour un autre compte, ni sans compte, même après la même sortie', () => {
    expect(invitedPieces(withOlive, 'un-troisieme-compte')).toEqual([]);
    expect(invitedPieces(withOlive, undefined)).toEqual([]);
  });

  it('une sortie au trainer simulé ne compte pas', () => {
    expect(invitedPieces([rideFixture(8, { companions: [olive], simulated: true })], tom)).toEqual([]);
  });
});
