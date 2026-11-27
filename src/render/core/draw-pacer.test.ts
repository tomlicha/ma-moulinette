import { describe, expect, it } from 'vitest';
import { DrawPacer } from './draw-pacer';

describe('DrawPacer', () => {
  it('sans intervalle, dessine chaque image', () => {
    const pacer = new DrawPacer();
    expect([0, 16, 33].map((t) => pacer.due(t))).toEqual([true, true, true]);
  });

  it('avec un intervalle, dessine la première image puis attend', () => {
    const pacer = new DrawPacer(1000);
    expect([5, 500, 1004, 1005, 1500].map((t) => pacer.due(t))).toEqual([true, false, false, true, false]);
  });

  it('redessine tout de suite quand le canevas n’est plus valable', () => {
    const pacer = new DrawPacer(1000);
    pacer.due(0);
    pacer.invalidate();
    expect(pacer.due(10)).toBe(true);
  });
});
