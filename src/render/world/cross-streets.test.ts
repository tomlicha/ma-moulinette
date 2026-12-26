import { describe, expect, it } from 'vitest';
import type { CityBuilding } from '../../domain/course/courses/montreal-city';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { drain } from '../../shared/util/background';
import { buildCityBuildings } from './city-buildings';
import { alleySpots, alleySpotsSteps, cityMouths, crossClearings, inCrossStreet, inMouth, openSpans, type Alley } from './cross-streets';
import { cityStreetStretches, inStreet } from './street-stretches';
import { sideOf, WorldLayout } from './world-layout';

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

  it('répondent comme le calcul complet : la boîte de chaque rue ne fait que gagner du temps', () => {
    // Pour chaque rue, des points sur son tracé, tout autour et loin d'elle, à deux marges.
    const reference = (x: number, z: number, margin: number) =>
      mouths.some(({ arm }) =>
        arm.pts.some((b, i) => {
          const p = arm.pts[i - 1];
          if (!p) return false;
          const ex = b.x - p.x;
          const ez = b.z - p.z;
          const t = Math.min(1, Math.max(0, ((x - p.x) * ex + (z - p.z) * ez) / (ex * ex + ez * ez || 1)));
          return Math.hypot(x - p.x - ex * t, z - p.z - ez * t) < arm.width / 2 + margin;
        }),
      );
    let inside = 0;
    for (const { arm } of mouths) {
      for (const q of arm.pts) {
        for (const [dx, dz] of [[0, 0], [3, 0], [-3, 2], [0, 9], [14, -14], [60, 60], [200, 0]] as const) {
          for (const margin of [0.5, 2.5]) {
            const got = inCrossStreet(mouths, q.x + dx, q.z + dz, margin);
            expect(got, `${q.x + dx} ${q.z + dz} ${margin}`).toBe(reference(q.x + dx, q.z + dz, margin));
            if (got) inside++;
          }
        }
      }
    }
    expect(inside).toBeGreaterThan(100);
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
    // 32 avant que les virages secs soient arrondis : le tracé a un peu changé, trois ruelles n'y trouvaient plus leur place ; une de plus
    // depuis que les virages sont lissés (`fairCurve`).
    expect(found.length).toBe(28);
    let hash = 0;
    for (const ch of found.map((a) => `${a.edge}:${a.side}:${a.s}`).join('|')) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    expect(hash).toBe(2473976837); // relevé avec les virages arrondis puis lissés (`fairCurve`)
  });
});
