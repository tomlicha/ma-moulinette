import { describe, expect, it } from 'vitest';
import { rideCompany } from './ride-company';

const members = () => [{ slot: 1, name: 'Tom', uid: 'u-me' }, { slot: 2, name: 'Lucie', uid: 'u-lucie' }, { slot: 3, name: 'Sans compte' }];
const group = (running: boolean, formed: boolean) => ({ running, formed, members });
const alone = { paced: false, following: false, me: 'u-me' };

describe('rideCompany', () => {
  it('seul : ni ensemble ni compagnons', () => {
    expect(rideCompany({ ...alone, group: group(false, false) })).toEqual({ together: false, companions: [] });
  });

  it('en balade : ensemble, avec les comptes des autres membres', () => {
    expect(rideCompany({ ...alone, group: group(true, false) })).toEqual({ together: true, companions: ['u-lucie'] });
  });

  it('en séance de groupe : comme avant, d’après le rythme imposé', () => {
    expect(rideCompany({ ...alone, paced: true, group: group(true, true) })).toEqual({ together: true, companions: ['u-lucie'] });
    expect(rideCompany({ ...alone, group: group(true, true) })).toEqual({ together: false, companions: [] });
  });

  it('en suivant quelqu’un : ensemble, sans compagnons de groupe', () => {
    expect(rideCompany({ ...alone, following: true, group: group(false, false) })).toEqual({ together: true, companions: [] });
  });
});
