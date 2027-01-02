import { describe, expect, it } from 'vitest';
import { MAX_FRIENDS } from '../../shared/protocol/friends';
import { parseClientMessage, parseServerMessage } from './group-protocol';

describe('message « friends »', () => {
  it("lit la liste d'amis, sans doublons", () => {
    expect(parseClientMessage(JSON.stringify({ type: 'friends', ids: ['u1', 'u2', 'u1'] }))).toEqual({ type: 'friends', ids: ['u1', 'u2'] });
    expect(parseClientMessage(JSON.stringify({ type: 'friends', ids: [] }))).toEqual({ type: 'friends', ids: [] });
  });

  it("accepte une liste de la taille maximale, malgré la limite des petits ordres", () => {
    const ids = Array.from({ length: MAX_FRIENDS }, (_, i) => `compte-${String(i).padStart(30, '0')}`);
    expect(parseClientMessage(JSON.stringify({ type: 'friends', ids }))?.type).toBe('friends');
  });

  it.each([
    ['trop d\'amis', { type: 'friends', ids: Array.from({ length: MAX_FRIENDS + 1 }, (_, i) => `u${i}`) }],
    ['pas une liste', { type: 'friends', ids: 'u1' }],
    ['un nombre', { type: 'friends', ids: [3] }],
    ['un identifiant avec espace', { type: 'friends', ids: ['a b'] }],
    ['un identifiant trop long', { type: 'friends', ids: ['x'.repeat(41)] }],
    ['sans liste', { type: 'friends' }],
  ])('refuse : %s', (_label, msg) => {
    expect(parseClientMessage(JSON.stringify(msg))).toBeUndefined();
  });
});

describe('réponse « who »', () => {
  const rider = { slot: 2, name: 'Léa', riding: true, uid: 'u2', friend: true, open: false };
  it("lit le compte, « ami » et « ouvert » de chaque coureur", () => {
    const m = parseServerMessage({ type: 'who', riders: [rider], groups: [], total: 1 });
    expect(m).toEqual({ type: 'who', riders: [rider], groups: [], total: 1 });
  });
  it.each([
    ['sans compte', { ...rider, uid: undefined }],
    ['compte invalide', { ...rider, uid: 'a b' }],
    ['« ami » absent', { ...rider, friend: undefined }],
    ['« ouvert » absent', { ...rider, open: 'oui' }],
  ])('refuse un coureur %s', (_label, r) => {
    expect(parseServerMessage({ type: 'who', riders: [r], groups: [], total: 1 })).toBeUndefined();
  });
});

describe('message « figure »', () => {
  it('lit le personnage porté', () => {
    expect(parseClientMessage('{"type":"figure","figure":"f"}')).toEqual({ type: 'figure', figure: 'f' });
    expect(parseClientMessage('{"type":"figure","figure":"m"}')).toEqual({ type: 'figure', figure: 'm' });
  });

  it('refuse un personnage inconnu', () => {
    expect(parseClientMessage('{"type":"figure","figure":"x"}')).toBeUndefined();
    expect(parseClientMessage('{"type":"figure"}')).toBeUndefined();
  });

  it('les membres d’un groupe portent l’identifiant de leur compte quand il est valable, sans lui sinon', () => {
    const m = parseServerMessage({ type: 'groupMembers', id: 'g1', leader: 1, members: [{ slot: 1, name: 'Tom', uid: 'd09b3a41-f775' }, { slot: 2, name: 'Léa' }, { slot: 3, name: 'X', uid: 'pas valable' }] });
    expect(m).toEqual({ type: 'groupMembers', id: 'g1', leader: 1, members: [{ slot: 1, name: 'Tom', uid: 'd09b3a41-f775' }, { slot: 2, name: 'Léa' }, { slot: 3, name: 'X' }] });
  });
});

describe('lancement de groupe', () => {
  it('lit « groupStartNow » du client', () => {
    expect(parseClientMessage('{"type":"groupStartNow"}')).toEqual({ type: 'groupStartNow' });
  });

  it('relit le nouvel horaire et l’invitation', () => {
    const time = { type: 'groupTime', id: 'g1', t0: 5000 } as const;
    const invite = { type: 'groupInvite', id: 'g1', name: 'Léa', workoutName: 'Sweet spot', t0: 5000 } as const;
    expect(parseServerMessage({ ...time })).toEqual(time);
    expect(parseServerMessage({ ...invite })).toEqual(invite);
  });

  it.each([
    ['groupTime sans heure', { type: 'groupTime', id: 'g1', t0: 'bientôt' }],
    ['groupInvite sans nom', { type: 'groupInvite', id: 'g1', workoutName: 'x', t0: 1 }],
  ])('refuse : %s', (_l, m) => {
    expect(parseServerMessage(m)).toBeUndefined();
  });
});

it('la place dans le peloton, dans les deux sens', () => {
  expect(parseClientMessage('{"type":"groupZone","zone":"front"}')).toEqual({ type: 'groupZone', zone: 'front' });
  expect(parseClientMessage('{"type":"groupZone","zone":"ahead"}')).toBeUndefined();
  expect(parseServerMessage({ type: 'groupZone', slot: 2, zone: 'back' })).toEqual({ type: 'groupZone', slot: 2, zone: 'back' });
  const members = [{ slot: 1, name: 'Léa', zone: 'front' }, { slot: 2, name: 'Tom', zone: 'ahead' }, { slot: 3, name: 'Zoé' }];
  const read = parseServerMessage({ type: 'groupMembers', id: 'g1', leader: 1, members });
  expect(read?.type === 'groupMembers' && read.members).toStrictEqual([{ slot: 1, name: 'Léa', zone: 'front' }, { slot: 2, name: 'Tom' }, { slot: 3, name: 'Zoé' }]);
});

it('la distance parcourue dans une balade, dans les deux sens', () => {
  const said = { type: 'groupDistance', distanceM: 1234.5, pedalling: true } as const;
  expect(parseClientMessage(JSON.stringify(said))).toEqual(said);
  for (const bad of [{ distanceM: -1 }, { distanceM: 1_000_001 }, { distanceM: 'loin' }, { pedalling: 1 }]) {
    expect(parseClientMessage(JSON.stringify({ ...said, ...bad }))).toBeUndefined();
  }
  expect(parseServerMessage({ ...said, slot: 3 })).toEqual({ ...said, slot: 3 });
  expect(parseServerMessage({ ...said })).toBeUndefined();
});

it('un groupe de balade se reconnaît dans la liste', () => {
  const g = { id: 'g1', name: 'Balade de Tom', workoutName: 'Balade libre', courseId: 'col', t0: 5000, durationS: 3600, count: 2 };
  const read = (x: object) => {
    const m = parseServerMessage({ type: 'who', riders: [], groups: [x], total: 0 });
    return m?.type === 'who' ? m.groups[0] : undefined;
  };
  expect(read({ ...g, freeRide: true })).toStrictEqual({ ...g, freeRide: true });
  expect(read(g)).toStrictEqual(g);
});

it('une invitation à une balade le dit', () => {
  const invite = { type: 'groupInvite', id: 'g1', name: 'Léa', workoutName: 'Balade libre', t0: 5 };
  expect(parseServerMessage({ ...invite, freeRide: true })).toStrictEqual({ ...invite, freeRide: true });
  expect(parseServerMessage(invite)).toStrictEqual(invite);
});

it('garde qui a ouvert un groupe, de quoi le nommer dans la langue du lecteur', () => {
  const summary = { id: 'g1', name: 'Séance de Léa', by: 'Léa', workoutName: 'Sweet spot', courseId: 'col', t0: 1, durationS: 1500, count: 1 };
  expect(parseServerMessage({ type: 'who', riders: [], groups: [summary], total: 0 })).toMatchObject({ groups: [{ by: 'Léa' }] });
  const workout = { name: 'Sweet spot', steps: [{ kind: 'steady', durationS: 60, target: { kind: 'ftp', from: 0.9, to: 0.9 } }], messages: [], warnings: [] };
  const group = { id: 'g1', name: 'Séance de Léa', by: 'Léa', workout, courseId: 'col', t0: 1, members: [], ftpW: 250, massKg: 75, leader: 1, routes: [] };
  expect(parseServerMessage({ type: 'groupState', group })).toMatchObject({ group: { by: 'Léa' } });
});
