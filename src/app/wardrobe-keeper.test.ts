import { describe, expect, it, vi } from 'vitest';
import { checkItem } from '../infra/sync/protocol';
import { WardrobeKeeper } from './wardrobe-keeper';

function keeper() {
  const data = new Map<string, string>();
  const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
  const journal = { record: vi.fn(), stamp: () => 5 };
  return { k: new WardrobeKeeper(store, journal), journal };
}

const mine = { choices: { 2: 'jersey-corail' }, outfit: { jersey: 'jersey-corail' } };

describe('vestiaire gardé', () => {
  it('est vide au départ et n’a rien à envoyer', () => {
    const { k } = keeper();
    expect(k.current()).toEqual({ choices: {}, outfit: {} });
    expect(k.all()).toEqual([]);
  });

  it('retient un changement, le note pour le compte et le dit', () => {
    const { k, journal } = keeper();
    const changed = vi.fn();
    k.on('changed', changed);
    k.save(mine);
    k.save(mine);
    expect(k.current()).toEqual(mine);
    expect(journal.record).toHaveBeenCalledTimes(1);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(checkItem(k.all()[0])).toBeDefined();
  });

  it('garde les choix des deux appareils, la tenue du compte, et renvoie ce que le compte ignorait', () => {
    const { k, journal } = keeper();
    k.save(mine);
    journal.record.mockClear();
    k.apply([{ kind: 'setting', id: 'wardrobe', updatedAt: 9, body: { choices: { 3: 'sock-soleil' }, outfit: { sock: 'sock-soleil' } } }]);
    expect(k.current()).toEqual({ choices: { 2: 'jersey-corail', 3: 'sock-soleil' }, outfit: { sock: 'sock-soleil' } });
    expect(journal.record).toHaveBeenCalledTimes(1);
  });

  it('ignore les autres réglages et un contenu invalide', () => {
    const { k } = keeper();
    k.apply([
      { kind: 'setting', id: 'ftp', updatedAt: 1, body: 200 },
      { kind: 'setting', id: 'wardrobe', updatedAt: 1, body: { choices: { x: 'a' }, outfit: {} } },
    ]);
    expect(k.all()).toEqual([]);
  });

  it('s’efface quand un autre compte prend l’appareil', () => {
    const { k } = keeper();
    k.save(mine);
    k.clear();
    expect(k.all()).toEqual([]);
  });

  it('un compte qui ignore un achat fait ici (app d’avant la boutique) le reçoit de nouveau', () => {
    const { k, journal } = keeper();
    k.save({ choices: {}, outfit: {}, bought: { 'roues-carbone': 800 } });
    journal.record.mockClear();
    k.apply([{ kind: 'setting', id: 'wardrobe', updatedAt: 9, body: { choices: {}, outfit: {} } }]);
    expect(k.current().bought).toEqual({ 'roues-carbone': 800 });
    expect(journal.record).toHaveBeenCalledTimes(1);
    expect(journal.record.mock.calls[0]![2]).toMatchObject({ bought: { 'roues-carbone': 800 } });
  });
});
