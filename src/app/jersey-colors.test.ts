import { describe, expect, it, vi } from 'vitest';
import type { Look } from '../domain/progress/wardrobe/saved';
import { JerseyColors } from './jersey-colors';

const flush = () => new Promise((r) => setTimeout(r));

function setup(load: () => Promise<(outfit: Look['outfit']) => number | undefined>) {
  const loading = vi.fn(load);
  const log = vi.fn();
  let colorOf: ((outfit: Look['outfit']) => number | undefined) | undefined;
  const colors = new JerseyColors({ load: loading, use: (f) => (colorOf = f), log });
  return { colors, loading, log, colorOf: () => colorOf };
}

describe('JerseyColors', () => {
  it('charge le catalogue une fois, et retient la couleur par tenue', async () => {
    const paint = vi.fn(() => 0xff6b5a);
    const s = setup(async () => paint);
    s.colors.ensure();
    s.colors.ensure();
    await flush();
    s.colors.ensure();
    expect(s.loading).toHaveBeenCalledTimes(1);
    const outfit = { jersey: 'jersey-corail' };
    expect([s.colorOf()!(outfit), s.colorOf()!(outfit)]).toEqual([0xff6b5a, 0xff6b5a]);
    expect(paint).toHaveBeenCalledTimes(1);
  });

  it('un chargement raté se dit, et la demande suivante réessaie', async () => {
    let tries = 0;
    const s = setup(() => (++tries === 1 ? Promise.reject(new Error('hors ligne')) : Promise.resolve(() => 1)));
    s.colors.ensure();
    await flush();
    expect(s.log).toHaveBeenCalledWith(expect.stringContaining('hors ligne'));
    expect(s.colorOf()).toBeUndefined();
    s.colors.ensure();
    await flush();
    expect(s.loading).toHaveBeenCalledTimes(2);
    expect(s.colorOf()!({})).toBe(1);
  });
});
