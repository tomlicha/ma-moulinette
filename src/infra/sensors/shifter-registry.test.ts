import { describe, expect, it } from 'vitest';
import type { KeyValueStore } from '../../shared/util/key-value-store';
import { ShifterRegistry } from './shifter-registry';

function memory(initial?: string): KeyValueStore {
  const data = new Map<string, string>(initial === undefined ? [] : [['mamoulinette.shifters', initial]]);
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

describe('ShifterRegistry', () => {
  it('retient les deux dernières manettes, sans doublon', () => {
    const r = new ShifterRegistry(memory());
    for (const id of ['a', 'b', 'a', 'c']) r.remember({ id, name: 'Zwift Click' });
    expect(r.list().map((s) => s.id)).toEqual(['a', 'c']);
  });

  it('oublie tout', () => {
    const r = new ShifterRegistry(memory());
    r.remember({ id: 'a', name: 'Zwift Click' });
    r.forget();
    expect(r.list()).toEqual([]);
  });

  it('repart de zéro sur un contenu corrompu ou un stockage bloqué', () => {
    expect(new ShifterRegistry(memory('{')).list()).toEqual([]);
    expect(new ShifterRegistry(memory('[{"id":1}]')).list()).toEqual([]);
    const blocked = new ShifterRegistry({
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceeded');
      },
      removeItem: () => {},
    });
    blocked.remember({ id: 'a', name: 'x' });
    expect(blocked.list()).toEqual([]);
  });
});
