import { describe, expect, it } from 'vitest';
import type { Ground } from './ground';
import { rideMix } from './ride-mix';

const at = (kmh: number, o: { ground?: Ground; draft?: number; onFoot?: boolean } = {}) =>
  rideMix({ speedMs: kmh / 3.6, draft: 0, ground: 'asphalt', ...o });
const levels = (m: ReturnType<typeof rideMix>) => [m.tyre, m.grain, m.cobbles, m.air];

describe('rideMix', () => {
  it('silence à l’arrêt, et pour une vitesse absurde', () => {
    for (const v of [0, -10, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(levels(rideMix({ speedMs: v, draft: Number.NaN, ground: 'cobbles' }))).toEqual([0, 0, 0, 0]);
    }
  });

  it('le pneu et l’air montent avec la vitesse, et s’éclaircissent', () => {
    const [slow, mid, fast] = [at(15), at(30), at(45)] as const;
    for (const k of ['tyre', 'tyreHz', 'air', 'airHz', 'rollRate'] as const) {
      expect(mid[k]).toBeGreaterThan(slow[k]);
      expect(fast[k]).toBeGreaterThan(mid[k]);
    }
  });

  it('en ville à 25 km/h, le pneu domine ; en descente à 65, l’air', () => {
    expect(at(25).tyre).toBeGreaterThan(2 * at(25).air);
    expect(at(65).air).toBeGreaterThanOrEqual(at(65).tyre);
  });

  it('dans une roue, l’air baisse de plus de moitié, le pneu ne change pas', () => {
    const alone = at(40);
    const sheltered = at(40, { draft: 0.35 });
    expect(sheltered.air).toBeLessThan(alone.air / 2);
    expect(sheltered.tyre).toBe(alone.tyre);
  });

  it('les pavés ne sonnent que sur les pavés', () => {
    expect(at(30, { ground: 'cobbles' }).cobbles).toBeGreaterThan(0.5);
    expect(at(30).cobbles).toBe(0);
  });

  it('en cabine, rien ; à pied, l’air seul', () => {
    expect(levels(at(30, { ground: 'cabin' }))).toEqual([0, 0, 0, 0]);
    const run = at(14, { onFoot: true });
    expect([run.tyre, run.grain, run.cobbles]).toEqual([0, 0, 0]);
    expect(run.air).toBeGreaterThan(0);
  });

  it('jamais au-dessus de 1, sur aucun sol, à 100 km/h', () => {
    for (const ground of ['asphalt', 'rough', 'concrete', 'cobbles', 'snowy', 'sky'] as const) {
      for (const l of levels(at(100, { ground }))) expect(l).toBeLessThanOrEqual(1);
    }
  });
});
