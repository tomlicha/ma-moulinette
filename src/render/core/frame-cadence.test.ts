import { describe, expect, it } from 'vitest';
import { FrameCadence } from './frame-cadence';

/**
 * Un écran qui appelle la vue toutes les `vsyncMs` ; `costMs` dit ce que coûte l'image d'un instant donné (une image
 * trop chère fait sauter des rafraîchissements). Rend les écarts entre les images montrées, à partir de `fromS`.
 */
function shown(cadence: FrameCadence, seconds: number, costMs: (atMs: number, i: number) => number, vsyncMs = 1000 / 60, fromS = 0, startMs = 0): number[] {
  const gaps: number[] = [];
  let now = startMs;
  let last: number | undefined;
  for (let i = 0; now < startMs + seconds * 1000; i++) {
    if (cadence.due(now)) {
      if (last !== undefined && now - startMs >= fromS * 1000) gaps.push(now - last);
      last = now;
      now += Math.max(1, Math.ceil(costMs(now, i) / vsyncMs - 1e-6)) * vsyncMs;
    } else now += vsyncMs;
  }
  return gaps;
}

/** Une image sur trois dépasse le rafraîchissement : 16,7 et 33,3 ms mêlés, ce que l'œil lit comme des à-coups. */
const uneven = (_: number, i: number) => (i % 3 === 0 ? 22 : 14);

describe('FrameCadence', () => {
  it('laisse toutes les images à une machine qui tient 60 par seconde', () => {
    const c = new FrameCadence();
    const gaps = shown(c, 30, () => 10);
    expect(c.halved).toBe(false);
    expect(Math.max(...gaps)).toBeLessThan(17);
  });

  it.each([1000 / 59, 1000 / 60, 1000 / 120, 1000 / 144])('quand les images s’étalent, les montre à intervalle régulier (écran à %d ms)', (vsync) => {
    const c = new FrameCadence();
    const gaps = shown(c, 30, uneven, vsync, 10);
    expect(c.halved).toBe(true);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(1);
    expect(Math.min(...gaps)).toBeGreaterThan(25);
  });

  it('ne ralentit pas pour une image lente isolée', () => {
    const c = new FrameCadence();
    shown(c, 30, (_, i) => (i % 100 === 0 ? 90 : 10));
    expect(c.halved).toBe(false);
  });

  it('une fois à la cadence régulière, n’en sort plus : retenter 60 en route ramènerait les à-coups', () => {
    const c = new FrameCadence();
    shown(c, 20, uneven);
    const later = shown(c, 120, () => 10, 1000 / 60, 0, 20_000);
    expect(c.halved).toBe(true);
    expect(Math.max(...later) - Math.min(...later)).toBeLessThan(1);
  });

  it('décide en quelques secondes', () => {
    const c = new FrameCadence();
    shown(c, 5, uneven);
    expect(c.halved).toBe(true);
  });

  it('ne compte pas une pause (onglet masqué) comme de la lenteur, et garde sa cadence à la reprise', () => {
    const c = new FrameCadence();
    for (let t = 0; t < 400; t++) c.due(t * 2000);
    expect(c.halved).toBe(false);
    shown(c, 15, uneven, 1000 / 60, 0, 900_000);
    c.reset();
    expect(c.halved).toBe(true);
  });
});
