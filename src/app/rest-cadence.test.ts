import { describe, expect, it } from 'vitest';
import { RestCadence } from './rest-cadence';

/** Combien d'images dessinées en une seconde d'images d'écran espacées de `stepMs`. */
function drawn(cadence: RestCadence, stepMs: number, from = 0, departing = false): number {
  let n = 0;
  for (let i = 0; i < Math.round(1000 / stepMs); i++) if (cadence.due(from + i * stepMs, departing)) n++;
  return n;
}

describe('RestCadence', () => {
  it('au repos, 10 images par seconde sur un écran à 60', () => {
    expect(drawn(new RestCadence(), 1000 / 60)).toBe(10);
  });

  it('pendant un départ, 30 images par seconde : le monde reste fluide', () => {
    expect(drawn(new RestCadence(), 1000 / 60, 0, true)).toBe(30);
  });

  it('un appareil qui peine dessine de moins en moins, sans jamais s’arrêter', () => {
    const cadence = new RestCadence();
    drawn(cadence, 100);
    drawn(cadence, 100, 1000);
    const n = drawn(cadence, 100, 2000);
    expect(n).toBeGreaterThanOrEqual(4);
    expect(n).toBeLessThanOrEqual(5);
  });

  it('une image dessinée ailleurs repousse la suivante', () => {
    const cadence = new RestCadence();
    cadence.drew(100);
    expect(cadence.due(184)).toBe(false);
    expect(cadence.due(200)).toBe(true);
  });
});
