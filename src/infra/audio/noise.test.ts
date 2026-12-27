import { describe, expect, it } from 'vitest';
import { knockLoop, pinkLoop, seeded, tyreLoop } from './noise';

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

describe('tyreLoop', () => {
  const loop = tyreLoop(RATE, RATE, seeded(1));
  /** Puissance moyenne autour de `hz` (Goertzel sur des bandes de 20 Hz, de part et d'autre). */
  const around = (hz: number) => {
    let total = 0;
    for (let f = hz * 0.9; f <= hz * 1.1; f += 20) {
      const c = 2 * Math.cos((2 * Math.PI * f) / RATE);
      let [s1, s2] = [0, 0];
      for (const v of loop) [s1, s2] = [v + c * s1 - s2, s1];
      total += (s1 * s1 + s2 * s2 - c * s1 * s2) / Math.ceil((hz * 0.2) / 20);
    }
    return total;
  };
  const db = (hz: number) => 10 * Math.log10(around(hz));

  it('dure au moins le temps demandé, à un niveau connu, sans saturer', () => {
    expect(loop.length).toBeGreaterThanOrEqual(RATE);
    expect(rms(loop)).toBeCloseTo(0.1, 2);
    expect(Math.max(...loop.map(Math.abs))).toBeLessThan(1);
  });

  it('a l’équilibre choisi à l’écoute : autour de 1 kHz, peu de graves et peu d’aigus', () => {
    expect(db(1000) - db(150)).toBeGreaterThan(10);
    expect(db(1000) - db(250)).toBeGreaterThan(8);
    expect(db(1000) - db(4000)).toBeGreaterThan(12);
    expect(db(1000) - db(8000)).toBeGreaterThan(17);
  });

  it('se referme sans claquer', () => {
    const steps = Array.from(loop.slice(1), (v, i) => Math.abs(v - loop[i]!)).sort((a, b) => a - b);
    expect(Math.abs(loop[0]! - loop.at(-1)!)).toBeLessThanOrEqual(steps[Math.floor(steps.length * 0.999)]!);
  });

  it('est la même à chaque visite', () => {
    expect(tyreLoop(500, RATE, seeded(3))).toEqual(tyreLoop(500, RATE, seeded(3)));
  });
});
