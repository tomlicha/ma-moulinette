import { describe, expect, it } from 'vitest';
import type { CityBuilding } from '../../domain/course/courses/montreal-city';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { drain } from '../../shared/util/background';
import { buildCityBuildings } from './city-buildings';
import { ALLEY_HALF_M, alleySpots, alleySpotsSteps, cityMouths, crossClearings, inCrossStreet, inMouth, openSpans, outsideBuildings, type Alley } from './cross-streets';
import { SIDEWALK_OUT_M } from './street-layout';
import { cityStreetStretches, inStreet, type StreetStretch } from './street-stretches';
import { sideOf, WorldLayout } from './world-layout';

/**
 * Les ruelles comme elles se cherchaient avant d'être découpées en étapes (et rendues moins chères) : un point tous les
 * 2 m, les douze points de la ruelle calculés d'abord. Lente (plus d'une seconde), elle ne sert qu'à vérifier que la
 * recherche rapide trouve exactement les mêmes.
 */
function referenceAlleys(stretches: readonly StreetStretch[], buildings: CityBuilding[]): Alley[] {
  const mouthsOf = cityMouths(layout, stretches);
  const clear = outsideBuildings(buildings);
  const out: Alley[] = [];
  for (const t of stretches) {
    const e = layout.network.edges.get(t.edge)!;
    for (const side of [1, -1] as const) {
      for (let s = t.from + 6; s <= t.to - 6; s += 2) {
        if (out.some((a) => a.edge === t.edge && a.side === side && Math.abs(a.s - s) < 150)) continue;
        if (inMouth(mouthsOf, t.edge, side, s, 10)) continue;
        const at = (along: number, lat: number) => {
          const p = e.pointAt(s + along);
          const across = sideOf(e.headingAt(s + along));
          return { x: p.x + across.x * side * lat, z: p.z + across.z * side * lat };
        };
        const road = layout.y(e.altitudeAt(s), e.pointAt(s).x, e.pointAt(s).z);
        const open = Array.from({ length: 12 }, (_, k) => at(0, SIDEWALK_OUT_M + 0.4 + k * 1.5)).every(
          (p) => clear(p.x, p.z, ALLEY_HALF_M + 0.15) && layout.nearestRoad(p.x, p.z).dist >= 7 && !inCrossStreet(mouthsOf, p.x, p.z, 2) && Math.abs(layout.groundY(p.x, p.z) - road) < 0.8,
        );
        if (!open) continue;
        const walled = [-6, 6].every((along) => [12, 15, 18, 21].some((lat) => !clear(at(along, lat).x, at(along, lat).z, 0.5)));
        if (walled) out.push({ edge: t.edge, side, s });
      }
    }
  }
  return out;
}

const layout = new WorldLayout(COL_DES_ERABLES);
const stretches = cityStreetStretches(layout);
const mouths = cityMouths(layout, stretches);

describe('les débouchés des rues transversales', () => {
  it('sont sur les tronçons de ville, entiers, à leur place le long de la route', () => {
    expect(mouths.length).toBeGreaterThan(25);
    for (const m of mouths) {
      expect(inStreet(stretches, m.edge, m.from, m.to), `${m.edge} ${m.s}`).toBe(true);
      expect(m.to - m.from).toBeGreaterThanOrEqual(m.arm.width);
      expect(m.to - m.from).toBeLessThanOrEqual(40);
      const p = layout.network.edges.get(m.edge)!.pointAt(m.s);
      expect(Math.hypot(p.x - m.arm.pts[0]!.x, p.z - m.arm.pts[0]!.z)).toBeLessThan(3);
    }
  });

  it('savent de quel côté part la rue', () => {
    for (const m of mouths) {
      const e = layout.network.edges.get(m.edge)!;
      const p = e.pointAt(m.s);
      const side = sideOf(e.headingAt(m.s));
      const end = m.arm.pts[m.arm.pts.length - 1]!;
      expect(Math.sign((end.x - p.x) * side.x + (end.z - p.z) * side.z), `${m.edge} ${m.s}`).toBe(m.side);
    }
    expect(mouths.some((m) => m.side === 1)).toBe(true);
    expect(mouths.some((m) => m.side === -1)).toBe(true);
  });

  it('ferment la place à ce qui longe la route, de leur côté seulement', () => {
    const m = mouths[0]!;
    expect(inMouth(mouths, m.edge, m.side, m.s)).toBe(true);
    expect(inMouth([m], m.edge, -m.side as 1 | -1, m.s)).toBe(false);
    expect(inMouth([m], m.edge, m.side, m.to + 3)).toBe(false);
    expect(inMouth([m], m.edge, m.side, m.to + 3, 4)).toBe(true);
  });

  it('occupent leur chaussée, et les emprises à dégager la suivent', () => {
    for (const m of mouths.slice(0, 10)) {
      const end = m.arm.pts[m.arm.pts.length - 1]!;
      expect(inCrossStreet(mouths, end.x, end.z, 0)).toBe(true);
    }
    expect(inCrossStreet(mouths, 0, 0, 5)).toBe(false);
    const clear = crossClearings(layout, mouths);
    expect(clear.length).toBeGreaterThan(mouths.length * 3);
    for (const c of clear) expect(layout.nearestRoad(c.x, c.z).dist).toBeGreaterThan(c.r);
  });

  it('enlèvent ce qui se recouvre dans les bandes du bord de la route', () => {
    expect(openSpans(0, 100, [{ from: 10, to: 20 }, { from: 15, to: 30 }, { from: 95, to: 120 }])).toEqual([[0, 10], [30, 95]]);
    expect(openSpans(0, 100, [])).toEqual([[0, 100]]);
    expect(openSpans(0, 100, [{ from: -5, to: 105 }])).toEqual([]);
  });
});

describe('les ruelles inventées', () => {
  const footprints = drain(buildCityBuildings(layout, crossClearings(layout, mouths))).userData.footprints as CityBuilding[];
  const alleys = alleySpots(layout, stretches, mouths, footprints);

  it('se glissent entre les immeubles, loin des rues transversales, espacées', () => {
    expect(alleys.length).toBeGreaterThan(3);
    for (const a of alleys) {
      expect(inStreet(stretches, a.edge, a.s - 4, a.s + 4)).toBe(true);
      expect(inMouth(mouths, a.edge, a.side, a.s, 8)).toBe(false);
      const e = layout.network.edges.get(a.edge)!;
      const p = e.pointAt(a.s);
      const side = sideOf(e.headingAt(a.s));
      for (let lat = 9; lat <= 22; lat += 2) {
        const x = p.x + side.x * a.side * lat;
        const z = p.z + side.z * a.side * lat;
        const inside = footprints.some((b) => {
          const c = Math.cos(b.angle);
          const s = Math.sin(b.angle);
          return Math.abs((x - b.x) * c + (z - b.z) * s) < b.w / 2 + 1.5 && Math.abs(-(x - b.x) * s + (z - b.z) * c) < b.d / 2 + 1.5;
        });
        expect(inside, `${a.edge} ${a.s} à ${lat}`).toBe(false);
      }
    }
    for (const a of alleys) for (const b of alleys) if (a !== b && a.edge === b.edge && a.side === b.side) expect(Math.abs(a.s - b.s)).toBeGreaterThanOrEqual(150);
  });

  it('restent les mêmes qu’avant le découpage en étapes, et se cherchent par petites tranches', () => {
    // Les immeubles tels que le monde les pose : les rues transversales connaissent leurs débouchés.
    const placed = drain(buildCityBuildings(layout, crossClearings(layout, mouths), undefined, mouths)).userData.footprints as CityBuilding[];
    const steps = alleySpotsSteps(layout, stretches, mouths, placed);
    let yields = 0;
    let found: Alley[];
    for (;;) {
      const r = steps.next();
      if (r.done) {
        found = r.value;
        break;
      }
      yields++;
    }
    // D'un seul bloc, la recherche figeait la page 1,1 s au lancement, sur tous les parcours.
    expect(yields).toBeGreaterThan(300);
    expect(found.length).toBeGreaterThan(3);
    expect(found).toEqual(referenceAlleys(stretches, placed));
  });
});
