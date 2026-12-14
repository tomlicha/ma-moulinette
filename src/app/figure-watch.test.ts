import { describe, expect, it, vi } from 'vitest';
import type { Figure } from '../shared/figure';
import { FigureWatch } from './figure-watch';

describe('suivre le personnage choisi', () => {
  it('ne prévient que quand le personnage change, pas pour une tenue', () => {
    let current: Figure = 'm';
    const apply = vi.fn();
    const watch = new FigureWatch(() => current, apply);
    watch.check(); // un maillot changé : même personnage
    expect(apply).not.toHaveBeenCalled();
    current = 'f';
    watch.check();
    watch.check();
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenLastCalledWith('f');
    current = 'm';
    watch.check();
    expect(apply).toHaveBeenLastCalledWith('m');
    expect(watch.current).toBe('m');
  });
});
