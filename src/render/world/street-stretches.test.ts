import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { cityStreetStretches, inStreet } from './street-stretches';
import { WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);

describe('les tronçons de rue', () => {
  it('ne concernent que les tronçons de ville de Montréal, loin des carrefours', () => {
    const stretches = cityStreetStretches(layout);
    expect(stretches.length).toBeGreaterThan(3);
    for (const t of stretches) {
      expect(t.edge).toMatch(/^montreal-/);
      expect(t.edge).not.toBe('montreal-camillien');
      expect(t.from).toBeGreaterThanOrEqual(22);
      expect(t.to).toBeLessThanOrEqual(layout.network.edges.get(t.edge)!.lengthM - 22);
    }
  });
});

describe('savoir si un bout de route est une rue', () => {
  const stretches = [{ edge: 'a', from: 100, to: 200 }];

  it('seulement sur sa route, et entièrement dans un tronçon', () => {
    expect(inStreet(stretches, 'a', 100, 104)).toBe(true);
    expect(inStreet(stretches, 'a', 150)).toBe(true);
    expect(inStreet(stretches, 'a', 98, 102)).toBe(false);
    expect(inStreet(stretches, 'a', 201)).toBe(false);
    expect(inStreet(stretches, 'b', 150)).toBe(false);
  });
});
