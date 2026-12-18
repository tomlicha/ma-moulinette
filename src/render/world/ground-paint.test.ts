import { describe, expect, it } from 'vitest';
import { drain, type Steps } from '../../shared/util/background';
import { GROUND_SIZE, halve, paintGround, paintRoad, ROAD_SIZE } from './ground-paint';

const WIDTH_M = 7;
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);
const road = drain(paintRoad(WIDTH_M));
const ground = drain(paintGround());

/** Écart moyen d'un canal entre les rangées `a` et `b` d'une tuile. */
function rowGap(data: Uint8Array, w: number, a: number, b: number, c: number): number {
  let sum = 0;
  for (let x = 0; x < w; x++) sum += Math.abs(data[(a * w + x) * 4 + c]! - data[(b * w + x) * 4 + c]!);
  return sum / w;
}
/** Le même entre colonnes. */
function columnGap(data: Uint8Array, w: number, h: number, a: number, b: number, c: number): number {
  let sum = 0;
  for (let y = 0; y < h; y++) sum += Math.abs(data[(y * w + a) * 4 + c]! - data[(y * w + b) * 4 + c]!);
  return sum / h;
}
/** Écart moyen entre rangées voisines, sur toute la tuile. */
function usualRowGap(data: Uint8Array, w: number, h: number, c: number): number {
  let sum = 0;
  for (let y = 1; y < h; y++) sum += rowGap(data, w, y - 1, y, c);
  return sum / (h - 1);
}

function timed(steps: Steps<unknown>) {
  let count = 0;
  let longest = 0;
  for (;;) {
    const t = performance.now();
    const r = steps.next();
    longest = Math.max(longest, performance.now() - t);
    count++;
    if (r.done) return { count, longest };
  }
}

describe('peinture du sol', () => {
  it('rend les mêmes octets à chaque chargement', () => {
    expect(same(drain(paintRoad(WIDTH_M)), road)).toBe(true);
    expect(same(drain(paintGround()), ground)).toBe(true);
  });

  it('raccorde la bande de route bout à bout', () => {
    const { w, h } = ROAD_SIZE;
    for (const c of [0, 1]) expect(rowGap(road, w, 0, h - 1, c)).toBeLessThan(usualRowGap(road, w, h, c) * 1.5 + 1);
  });

  it('raccorde la tuile de pré sur ses deux côtés', () => {
    const n = GROUND_SIZE;
    const usual = usualRowGap(ground, n, n, 0);
    expect(rowGap(ground, n, 0, n - 1, 0)).toBeLessThan(usual * 1.5);
    expect(columnGap(ground, n, n, 0, n - 1, 0)).toBeLessThan(usual * 1.5);
  });

  it('ne laisse le sable mordre qu’à moins de 25 cm des bords', () => {
    const { w, h } = ROAD_SIZE;
    const reach = Math.ceil((0.25 / WIDTH_M) * w);
    let beyond = 0;
    let bitten = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!road[(y * w + x) * 4 + 2]) continue;
        if (x >= reach && x < w - reach) beyond++;
        else bitten++;
      }
    }
    expect(beyond).toBe(0);
    expect(bitten).toBeGreaterThan(0);
  });

  it('sème peu de fleurs', () => {
    let daisies = 0;
    for (let i = 3; i < ground.length; i += 4) if (ground[i] === 0) daisies++;
    expect(daisies).toBeGreaterThan(0);
    expect(daisies / (GROUND_SIZE * GROUND_SIZE)).toBeLessThan(0.01);
  });

  it('peint par petites étapes', () => {
    for (const steps of [paintRoad(WIDTH_M), paintGround()]) {
      const { count, longest } = timed(steps);
      expect(count).toBeGreaterThan(20);
      expect(longest).toBeLessThan(200);
    }
  });
});

describe('halve', () => {
  it('moyenne quatre texels, canal par canal', () => {
    const data = new Uint8Array([0, 10, 0, 255, 4, 10, 0, 255, 8, 20, 0, 255, 12, 20, 100, 255]);
    expect(Array.from(halve(data, 2, 2))).toEqual([6, 15, 25, 255]);
  });
});
