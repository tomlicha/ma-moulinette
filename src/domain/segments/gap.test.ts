import { describe, expect, it } from 'vitest';
import { formatDelta, gapMs, timeAtMs } from './gap';

// Un effort régulier sur 300 m : un passage tous les 10 m, une seconde chacun.
const ref = { splitsMs: Array.from({ length: 30 }, (_, i) => (i + 1) * 1000) };

describe('écart au même endroit', () => {
  it('avance négative, retard positif', () => {
    expect(gapMs(ref, 300, 150, 14_000)).toBe(-1000);
    expect(gapMs(ref, 300, 150, 17_000)).toBe(2000);
  });

  it('interpole entre les passages, depuis 0 avant le premier', () => {
    expect(timeAtMs(ref, 300, 5)).toBe(500);
    expect(timeAtMs(ref, 300, 155)).toBe(15_500);
    expect(timeAtMs(ref, 300, 0)).toBe(0);
    expect(timeAtMs(ref, 300, 400)).toBe(30_000);
  });

  it('le dernier passage est à l’arrivée, même quand le pas ne tombe pas juste', () => {
    expect(timeAtMs({ splitsMs: [1000, 2000, 2500] }, 25, 22.5)).toBe(2250);
  });

  it('s’écrit en secondes entières signées', () => {
    expect(formatDelta(-4200)).toBe('−4 s');
    expect(formatDelta(12_000)).toBe('+12 s');
    expect(formatDelta(-300)).toBe('0 s');
  });
});
