import { describe, expect, it } from 'vitest';
import type { Wardrobe } from '../domain/progress/wardrobe/saved';
import type { SyncItem } from '../infra/sync/protocol';
import { keepWardrobeGains } from './keep-wardrobe-gains';

const item = (body: Wardrobe, updatedAt: number): SyncItem => ({ kind: 'setting', id: 'wardrobe', body, updatedAt });
const bare: Wardrobe = { choices: {}, outfit: {} };
const paid: Wardrobe = { choices: {}, outfit: { bike: 'velo-classique' }, bought: { 'velo-classique': 1500 } };

describe('vestiaire gardé au compte', () => {
  it('laisse passer un envoi qui sait tout ce que le compte sait', () => {
    const newer = item(paid, 20);
    expect(keepWardrobeGains(newer, item(bare, 10))).toBe(newer);
    expect(keepWardrobeGains(newer, undefined)).toBe(newer);
    // Le même envoi répété : rien à rajouter.
    expect(keepWardrobeGains(newer, item(paid, 20))).toBe(newer);
  });

  it('complète un envoi plus récent qui ignore un achat, avec un horodatage après les deux', () => {
    expect(keepWardrobeGains(item(bare, 20), item(paid, 10))).toEqual(item({ choices: {}, outfit: {}, bought: paid.bought }, 21));
  });

  it('ajoute au compte l’achat d’un envoi plus ancien, sans changer la tenue la plus récente', () => {
    expect(keepWardrobeGains(item(paid, 10), item(bare, 20))).toEqual(item({ choices: {}, outfit: {}, bought: paid.bought }, 21));
  });

  it('ne touche pas à ce qui n’est pas un vestiaire', () => {
    const odd = { kind: 'setting' as const, id: 'wardrobe', body: null, updatedAt: 30 };
    expect(keepWardrobeGains(odd, item(paid, 10))).toBe(odd);
  });
});
