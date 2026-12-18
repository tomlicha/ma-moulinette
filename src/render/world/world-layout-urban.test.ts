import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { sideOf, URBAN_FULL_M, URBAN_GONE_M, WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);

/** Part de ville à l'abscisse `s` de la route `id`, décalée de `lat` m sur le côté gauche (0 : sur l'axe). */
function urbanOn(id: string, s: number, lat = 0): number {
  const e = layout.network.edges.get(id)!;
  const p = e.pointAt(s);
  const side = sideOf(e.headingAt(s));
  const x = p.x + side.x * lat;
  const z = p.z + side.z * lat;
  return layout.urbanAt(layout.nearestRoad(x, z));
}

describe('la part de ville de Montréal', () => {
  it('est entière sur les tronçons urbains, liaison comprise', () => {
    expect(layout.hasCity).toBe(true);
    expect(urbanOn('montreal-parc', 300)).toBe(1);
    expect(urbanOn('montreal-pagnuelo', 1500)).toBe(1);
    expect(urbanOn('montreal-polytechnique', 1500)).toBe(1);
    expect(urbanOn('montreal-liaison', 500)).toBe(1);
  });

  it('couvre la liaison jusqu’au demi-tour (son tronçon « town » va au bout de la route)', () => {
    const e = layout.network.edges.get('montreal-liaison')!;
    expect(layout.network.characterAt(e.id, e.lengthM - 10)).toBe('town');
    expect(urbanOn('montreal-liaison', e.lengthM - 10)).toBe(1);
  });

  it('est nulle dans la forêt de la côte Camillien-Houde, jusqu’en haut', () => {
    for (const s of [1500, 2980, 3200]) expect(urbanOn('montreal-camillien', s), `s = ${s}`).toBe(0);
    for (const s of [1500, 3200]) expect(layout.network.characterAt('montreal-camillien', s)).toBe('park');
  });

  it('est nulle ailleurs : tronçons « town » de l’Alpe et de Mont-Tremblant, routes des Érables', () => {
    expect(layout.network.characterAt('alpe-d211', 100)).toBe('town');
    expect(urbanOn('alpe-d211', 100)).toBe(0);
    expect(layout.network.characterAt('tremblant-station', 100)).toBe('town');
    expect(urbanOn('tremblant-station', 100)).toBe(0);
    const home = layout.edges.find((e) => !layout.network.def.regions!.some((r) => r.edges.includes(e.id)) && !e.id.startsWith('montreal'))!;
    expect(urbanOn(home.id, home.lengthM / 2)).toBe(0);
  });

  it('se fond le long de la route côté forêt, dans les deux sens, sans coupure', () => {
    const fadeM = layout.regions.find((r) => r.def.id === 'montreal')!.def.city!.fadeM;
    const steps = [0, 50, 100, 150, 200, 250];
    const foot = steps.map((d) => urbanOn('montreal-camillien', d));
    const top = steps.map((d) => urbanOn('montreal-camillien', 3454 - d));
    for (const list of [foot, top]) {
      expect(list[0]).toBe(1);
      for (let i = 1; i < list.length; i++) expect(list[i]!).toBeLessThanOrEqual(list[i - 1]!);
      expect(list[steps.indexOf(fadeM)]!).toBeCloseTo(0, 2);
      expect(list[2]!).toBeGreaterThan(0);
      expect(list[2]!).toBeLessThan(1);
    }
  });

  it('tombe avec l’écart à la route, hors de portée la forêt revient', () => {
    expect(urbanOn('montreal-parc', 300, -60)).toBe(1);
    const mid = urbanOn('montreal-parc', 300, -(URBAN_FULL_M + URBAN_GONE_M) / 2);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    expect(urbanOn('montreal-parc', 300, -(URBAN_GONE_M + 10))).toBe(0);
  });
});
