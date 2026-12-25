import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { placedBuildings } from './real-buildings';
import { townFrontage } from './tremblant-frontage';
import { WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);

describe('la façade sur une rue de village', () => {
  it('se trouve sur la rue Saint-Jovite, pas au milieu de la campagne', () => {
    const faced = placedBuildings().flatMap((b) => {
      const f = townFrontage(layout, b);
      return f ? [{ b, f }] : [];
    });
    expect(faced.filter((x) => x.f.e.id === 'tremblant-jovite').length).toBeGreaterThan(20);
    for (const { f } of faced) {
      expect(layout.network.characterAt(f.e.id, f.s)).toBe('town');
      expect(f.front).toBeLessThanOrEqual(22);
    }
  });
});
