import { describe, expect, it } from 'vitest';
import type { CityBuilding } from '../../domain/course/courses/montreal-city';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { drain } from '../../shared/util/background';
import { buildCityBuildings } from './city-buildings';
import { alleySpots, cityMouths, crossClearings, inAlley, inCrossStreet, outsideBuildings } from './cross-streets';
import { alleyItems, junctionItems } from './junction-items';
import type { StreetPlacement } from './street-layout';
import { cityStreetStretches } from './street-stretches';
import { WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);
const stretches = cityStreetStretches(layout);
const mouths = cityMouths(layout, stretches);
const footprints = drain(buildCityBuildings(layout, crossClearings(layout, mouths))).userData.footprints as CityBuilding[];
const alleys = alleySpots(layout, stretches, mouths, footprints);
const items = junctionItems(layout, mouths);
const of = (list: StreetPlacement[], ...parts: string[]) => list.filter((i) => parts.includes(i.part));
const road = (i: { x: number; z: number }) => layout.nearestRoad(i.x, i.z).dist;
/** Vers où regarde le `+x` de l'objet : se rapproche-t-il du circuit ? */
const facesRoute = (i: StreetPlacement) => road({ x: i.x + Math.cos(i.yaw), z: i.z - Math.sin(i.yaw) }) < road(i);

describe('les objets des carrefours', () => {
  it('ferment chaque rue d’une barrière, juste après le trottoir', () => {
    const barriers = of(items, 'barrier');
    expect(barriers.length).toBeGreaterThan(mouths.length * 2);
    for (const b of barriers) {
      expect(road(b), `${b.x} ${b.z}`).toBeGreaterThan(7.2);
      expect(inCrossStreet(mouths, b.x, b.z, 0.5)).toBe(true);
      expect(facesRoute(b)).toBe(true);
    }
  });

  it('font attendre une voiture derrière', () => {
    const cars = of(items, 'sedan', 'hatch', 'suv');
    expect(cars.length).toBeGreaterThan(mouths.length / 2);
    for (const c of cars) {
      expect(road(c)).toBeGreaterThan(11);
      expect(inCrossStreet(mouths, c.x, c.z, 0)).toBe(true);
    }
  });

  it('plantent un feu sur le trottoir aux carrefours qui en ont, tourné vers la chaussée', () => {
    const lights = of(items, 'light');
    expect(lights.length).toBeGreaterThan(10);
    expect(lights.length).toBeLessThanOrEqual(mouths.filter((m) => m.arm.signals).length);
    for (const l of lights) {
      expect(road(l)).toBeGreaterThan(5.7);
      expect(road(l)).toBeLessThan(7.6);
      expect(facesRoute(l)).toBe(true);
    }
  });

  it('plantent un ARRÊT au coin des rues qui en ont, hors de leur chaussée', () => {
    const stops = of(items, 'stop');
    expect(stops.length).toBeGreaterThan(3);
    for (const s of stops) {
      expect(road(s)).toBeGreaterThan(6.5);
      expect(inCrossStreet(mouths, s.x, s.z, -0.1)).toBe(false);
    }
  });

  it('plantent l’ARRÊT à droite de qui arrive vers le circuit, avec sa ligne d’arrêt sur sa voie', () => {
    const stops = of(items, 'stop');
    const lines = of(items, 'stopline');
    expect(lines.length).toBeGreaterThan(3);
    for (const s of stops) {
      // La face (+x) regarde qui arrive : la droite de qui arrive est `(-sin yaw, -cos yaw)`.
      const line = lines.find((l) => Math.hypot(l.x - s.x, l.z - s.z) < 9);
      if (!line) continue;
      const right = -(s.x - line.x) * Math.sin(s.yaw) - (s.z - line.z) * Math.cos(s.yaw);
      expect(right).toBeGreaterThan(0);
    }
  });
});

describe('les objets des ruelles', () => {
  const lane = alleyItems(layout, alleys, outsideBuildings(footprints));

  it('clôturent la voie des deux côtés, avec des hangars et de la verdure', () => {
    expect(of(lane, 'woodfence').length).toBeGreaterThan(alleys.length * 6);
    expect(of(lane, 'shed').length).toBeGreaterThan(0);
    expect(of(lane, 'bush').length).toBeGreaterThan(alleys.length);
  });

  it('restent loin du circuit, hors des immeubles et de la voie', () => {
    const clear = outsideBuildings(footprints);
    for (const i of lane) {
      expect(road(i), `${i.part} ${i.x} ${i.z}`).toBeGreaterThan(8);
      expect(clear(i.x, i.z, 0.1), `${i.part} ${i.x} ${i.z}`).toBe(true);
    }
    for (const i of of(lane, 'woodfence', 'shed')) expect(inAlley(layout, alleys, i.x, i.z, -0.05)).toBe(false);
  });
});
