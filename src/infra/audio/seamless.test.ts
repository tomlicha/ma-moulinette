import { describe, expect, it } from 'vitest';
import { pinkLoop, seeded } from './noise';
import { seamless } from './seamless';

describe('seamless', () => {
  it('raccorde la fin au début', () => {
    // Une rampe : le pire raccord possible sans fondu.
    const ramp = Float32Array.from({ length: 1000 }, (_, i) => i / 1000);
    const loop = seamless(ramp, 200);
    expect(loop).toHaveLength(800);
    expect(Math.abs(loop[0]! - loop[799]!)).toBeLessThan(0.02);
    expect(loop[500]).toBe(ramp[500]);
  });

  it('garde le niveau dans le fondu', () => {
    const loop = seamless(pinkLoop(40_000, seeded(3)), 8000);
    const rms = (a: number, b: number) => Math.sqrt(loop.slice(a, b).reduce((s, v) => s + v * v, 0) / (b - a));
    expect(rms(0, 8000) / rms(8000, 32_000)).toBeGreaterThan(0.6);
    expect(rms(0, 8000) / rms(8000, 32_000)).toBeLessThan(1.6);
  });

  it('laisse de côté les silences des bouts, et supporte un son trop court', () => {
    const padded = new Float32Array(300).fill(0.5, 50, 250);
    expect(Math.min(...seamless(padded, 40, 50))).toBeGreaterThan(0.4);
    expect(seamless(new Float32Array(3), 100)).toHaveLength(2);
    expect(seamless(new Float32Array(3), 100, 5)).toHaveLength(0);
  });
});
