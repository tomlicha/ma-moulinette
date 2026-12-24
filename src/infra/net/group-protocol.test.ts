import { describe, expect, it } from 'vitest';
import { PIECES, SLOTS } from '../../domain/progress/wardrobe/pieces';
import { checkLook } from '../../domain/progress/wardrobe/saved';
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

describe('message « look »', () => {
  const look = (outfit: Record<string, string>, sport = 'bike') => JSON.stringify({ type: 'look', sport, outfit });
  const longest = (slot: string) => PIECES.filter((p) => p.slot === slot).map((p) => p.id).sort((a, b) => b.length - a.length)[0]!;

  it('accepte une allure pleine, plus longue qu’un petit ordre', () => {
    const outfit = Object.fromEntries(SLOTS.map((slot) => [slot, longest(slot)]));
    const text = look(outfit);
    expect(text.length).toBeGreaterThan(256);
    expect(parseClientMessage(text)).toEqual({ type: 'look', sport: 'bike', outfit });
  });

  it('refuse au-delà de 1000 caractères', () => {
    // 24 emplacements au plus long : une allure que `checkLook` accepte, refusée pour sa seule longueur.
    const outfit = Object.fromEntries(Array.from({ length: 24 }, (_, i) => [String(i).padStart(32, 's'), 'x'.repeat(32)]));
    expect(checkLook({ sport: 'bike', outfit })).toBeDefined();
    const fits = look(Object.fromEntries(Object.entries(outfit).slice(0, 8)));
    expect(fits.length).toBeLessThanOrEqual(1000);
    expect(parseClientMessage(fits)).toBeDefined();
    expect(look(outfit).length).toBeGreaterThan(1000);
    expect(parseClientMessage(look(outfit))).toBeUndefined();
  });

  it('refuse une allure mal formée', () => {
    expect(parseClientMessage(look({}, 'ski'))).toBeUndefined();
    expect(parseClientMessage(look({ jersey: 'Pas Un Id' }))).toBeUndefined();
    expect(parseClientMessage('{"type":"look","sport":"run"}')).toBeUndefined();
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
