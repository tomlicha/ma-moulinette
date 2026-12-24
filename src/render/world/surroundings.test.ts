import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { placeMix } from '../../domain/sound/places';
import { SurroundingsProbe } from './surroundings';
import { WinterMask } from './winter';
import { WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);
const summer = new SurroundingsProbe(layout, WinterMask.of(layout, false));
const winter = new SurroundingsProbe(layout, WinterMask.of(layout, true));

/** Ce qui entoure la route `id` à l'abscisse `s` ; `back` : parcourue en sens inverse. */
function on(probe: SurroundingsProbe, id: string, s: number, back = false) {
  const e = layout.network.edges.get(id)!;
  const p = e.pointAt(s);
  return probe.at(p.x, p.z, e.altitudeAt(s), e.headingAt(s) + (back ? Math.PI : 0), false);
}
/** Part des points de la route `id`, tous les 50 m, où `test` est vrai. */
function share(probe: SurroundingsProbe, id: string, test: (a: ReturnType<typeof on>) => boolean): number {
  const { lengthM } = layout.network.edges.get(id)!;
  let [n, yes] = [0, 0];
  for (let s = 0; s < lengthM; s += 50) {
    n++;
    if (test(on(probe, id, s))) yes++;
  }
  return yes / n;
}

describe('SurroundingsProbe', () => {
  it('la ville à Montréal, sans forêt ; la forêt dans la côte Camillien-Houde, sans ville', () => {
    const street = on(summer, 'montreal-pagnuelo', 1500);
    expect(street.city).toBe(1);
    expect(street.trees).toBe(0);
    expect(share(summer, 'montreal-camillien', (a) => a.trees > 0.3 && a.city < 0.3)).toBeGreaterThan(0.4);
  });

  it('les érables du Col, et les prés entre deux forêts', () => {
    expect(share(summer, 'col', (a) => a.trees > 0.3)).toBeGreaterThan(0.6);
    expect(share(summer, 'pres', (a) => a.trees < 0.3)).toBeGreaterThan(0.4);
  });

  it('l’eau le long du Canal, du même côté qu’à l’image quel que soit le sens', () => {
    expect(share(summer, 'canal', (a) => a.water > 0.3)).toBeGreaterThan(0.8);
    const there = on(summer, 'canal', 1500);
    const back = on(summer, 'canal', 1500, true);
    expect(Math.abs(there.waterPan)).toBeGreaterThan(0.3);
    expect(back.waterPan).toBeCloseTo(-there.waterPan, 5);
    // Vérifié sur la carte : un pas de ce côté rapproche de l'eau.
    const e = layout.network.edges.get('canal')!;
    const p = e.pointAt(1500);
    const right = e.headingAt(1500) + Math.PI / 2;
    const step = 10 * Math.sign(there.waterPan);
    expect(layout.waterAt(p.x + step * Math.cos(right), p.z + step * Math.sin(right)).sd).toBeLessThan(layout.waterAt(p.x, p.z).sd);
  });

  it('l’hiver couvre Montréal et Mont-Tremblant, pas les Érables', () => {
    expect(on(winter, 'tremblant-117', 8000).winter).toBe(1);
    expect(on(winter, 'montreal-camillien', 1500).winter).toBe(1);
    expect(on(winter, 'col', 3000).winter).toBe(0);
    expect(placeMix(on(winter, 'tremblant-117', 8000), 'snowy').birds.level).toBe(0);
  });
});
