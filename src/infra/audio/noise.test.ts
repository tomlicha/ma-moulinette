import { describe, expect, it } from 'vitest';
import { knockLoop, pinkLoop, seeded } from './noise';

const rms = (x: Float32Array) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);
const RATE = 24_000;

describe('pinkLoop', () => {
  const loop = pinkLoop(RATE * 2, seeded(1));

  it('a un niveau connu et ne sature pas', () => {
    expect(rms(loop)).toBeCloseTo(0.2, 2);
    expect(Math.max(...loop.map(Math.abs))).toBeLessThanOrEqual(1);
  });

  it('se referme sans claquer : le raccord ne saute pas plus que le reste', () => {
    const steps = Array.from(loop.slice(1), (v, i) => Math.abs(v - loop[i]!)).sort((a, b) => a - b);
    expect(Math.abs(loop[0]! - loop.at(-1)!)).toBeLessThanOrEqual(steps[Math.floor(steps.length * 0.999)]!);
  });

  it('garde le même niveau dans le fondu qu’ailleurs', () => {
    const head = rms(loop.slice(0, RATE / 4));
    const body = rms(loop.slice(RATE / 2, RATE));
    expect(head / body).toBeGreaterThan(0.6);
    expect(head / body).toBeLessThan(1.6);
  });

  it('est la même à chaque visite', () => {
    expect(pinkLoop(500, seeded(3))).toEqual(pinkLoop(500, seeded(3)));
  });
});

describe('knockLoop', () => {
  it('donne un signal fini, au niveau demandé, même plus court qu’un choc', () => {
    for (const n of [50, RATE]) {
      const x = knockLoop(n, RATE, { everyS: 0.02, jitter: 0.8, decayS: 0.004 }, seeded(2));
      expect(x.every(Number.isFinite)).toBe(true);
      expect(rms(x)).toBeGreaterThan(0.05);
    }
  });
});
