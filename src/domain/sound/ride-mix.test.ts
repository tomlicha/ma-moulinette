import { describe, expect, it } from 'vitest';
import type { Ground } from './ground';
import { rideMix } from './ride-mix';

const at = (kmh: number, o: { ground?: Ground; pedalling?: boolean; onFoot?: boolean } = {}) =>
  rideMix({ speedMs: kmh / 3.6, pedalling: true, ground: 'asphalt', ...o });
const levels = (m: ReturnType<typeof rideMix>) => [m.pedal, m.cobbles];

describe('rideMix', () => {
  it('silence à l’arrêt, et pour une vitesse absurde', () => {
    for (const v of [0, -10, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(levels(rideMix({ speedMs: v, pedalling: true, ground: 'cobbles' }))).toEqual([0, 0]);
    }
  });

  it('le pédalage monte et s’éclaircit avec la vitesse, à son plein dès 30 km/h', () => {
    const [slow, mid, full] = [at(10), at(20), at(30)] as const;
    for (const k of ['pedal', 'pedalRate'] as const) {
      expect(mid[k]).toBeGreaterThan(slow[k]);
      expect(full[k]).toBeGreaterThan(mid[k]);
    }
    expect([full.pedal, full.pedalRate]).toEqual([1, 1]);
    expect(levels(at(60))).toEqual(levels(full));
  });

  it('sans pédaler, plus de pédalage : les pavés sonnent encore', () => {
    const free = at(30, { pedalling: false, ground: 'cobbles' });
    expect(free.pedal).toBe(0);
    expect(free.cobbles).toBeGreaterThan(0.5);
  });

  it('les pavés ne sonnent que sur les pavés', () => {
    expect(at(30, { ground: 'cobbles' }).cobbles).toBeGreaterThan(0.5);
    expect(at(30).cobbles).toBe(0);
  });

  it('en cabine comme à pied, rien', () => {
    expect(levels(at(30, { ground: 'cabin' }))).toEqual([0, 0]);
    expect(levels(at(14, { onFoot: true, ground: 'cobbles' }))).toEqual([0, 0]);
  });

  it('jamais au-dessus de 1, sur aucun sol, à 100 km/h', () => {
    for (const ground of ['asphalt', 'rough', 'concrete', 'cobbles', 'snowy', 'sky'] as const) {
      for (const l of levels(at(100, { ground }))) expect(l).toBeLessThanOrEqual(1);
    }
  });
});
