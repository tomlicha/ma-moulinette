import { describe, expect, it } from 'vitest';
import { loadResolutionMemory, RESOLUTION_MEMORY_KEY, saveResolutionMemory } from './resolution-memory';

const memory = () => {
  const mem = new Map<string, string>();
  return { mem, store: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) } };
};
const good = { max: 2, held: 1.5, fails: [{ level: 2, count: 2, until: 1_800_000_000_000 }] };

describe('mémoire du régulateur de résolution', () => {
  it('relit ce qu’elle a écrit', () => {
    const { store, mem } = memory();
    saveResolutionMemory(good, store);
    expect(mem.has(RESOLUTION_MEMORY_KEY)).toBe(true);
    expect(loadResolutionMemory(2, store)).toEqual(good);
  });

  it('garde une mémoire où aucune densité n’a encore été prouvée (held à 0) : les échecs comptent déjà', () => {
    const { store } = memory();
    const unproven = { ...good, held: 0 };
    saveResolutionMemory(unproven, store);
    expect(loadResolutionMemory(2, store)).toEqual(unproven);
  });

  it('oublie la mémoire d’un autre écran', () => {
    const { store } = memory();
    saveResolutionMemory(good, store);
    expect(loadResolutionMemory(1.5, store)).toBeUndefined();
  });

  it('ignore une mémoire absente, illisible ou truquée', () => {
    const { store, mem } = memory();
    expect(loadResolutionMemory(2, store)).toBeUndefined();
    for (const bad of ['pas du json', 'null', '[]', JSON.stringify({ ...good, held: 'x' }), JSON.stringify({ ...good, held: 99 }), JSON.stringify({ ...good, fails: [{ level: 2, count: 0, until: 1 }] }), JSON.stringify({ ...good, fails: Array(40).fill(good.fails[0]) })]) {
      mem.set(RESOLUTION_MEMORY_KEY, bad);
      expect(loadResolutionMemory(2, store)).toBeUndefined();
    }
  });

  it('tient sans stockage ou avec un stockage qui refuse', () => {
    expect(loadResolutionMemory(2, undefined)).toBeUndefined();
    const refused = { getItem: () => { throw new Error('refusé'); }, setItem: () => { throw new Error('refusé'); } };
    expect(loadResolutionMemory(2, refused)).toBeUndefined();
    expect(() => saveResolutionMemory(good, refused)).not.toThrow();
  });
});
