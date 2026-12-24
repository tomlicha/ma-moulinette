import { describe, expect, it } from 'vitest';
import { PARKING_OUT_M, SIDEWALK_OUT_M, streetItems, type Street, type StreetPart } from './street-layout';

/** Une route droite vers +x : le côté gauche est en -z. */
const straight = (slope = 0): Street => ({ from: 100, to: 2100, pointAt: (s) => ({ x: s, z: 0 }), headingAt: () => 0, heightAt: (s) => s * slope });
const items = streetItems(straight(), () => true);
const of = (...parts: StreetPart[]) => items.filter((i) => parts.includes(i.part));
const cars = of('sedan', 'hatch', 'suv');

describe('les objets de la rue', () => {
  it('sont de toutes les sortes sur 2 km, des deux côtés', () => {
    for (const part of ['sedan', 'hatch', 'suv', 'bixi', 'shelter', 'bench', 'hydrant', 'mailbox', 'cones', 'steam', 'signs'] as const) expect(of(part).length, part).toBeGreaterThan(0);
    for (const side of [-1, 1]) expect(cars.filter((c) => Math.sign(c.z) === side).length).toBeGreaterThan(100);
  });

  it('gardent la coupe de la rue : stationnement au bord de la chaussée, mobilier sur le trottoir', () => {
    for (const i of of('sedan', 'hatch', 'suv', 'bixi', 'cones', 'steam')) {
      expect(Math.abs(i.z)).toBeGreaterThan(3.5 + 0.9);
      expect(Math.abs(i.z)).toBeLessThan(PARKING_OUT_M);
    }
    for (const i of of('shelter', 'bench', 'hydrant', 'mailbox', 'signs')) {
      expect(Math.abs(i.z)).toBeGreaterThan(PARKING_OUT_M);
      expect(Math.abs(i.z)).toBeLessThan(SIDEWALK_OUT_M);
    }
  });

  it('restent entre le début et la fin du tronçon', () => {
    for (const i of items) {
      expect(i.x).toBeGreaterThanOrEqual(100);
      expect(i.x).toBeLessThanOrEqual(2100);
    }
  });

  it('tournent leur +x vers la chaussée', () => {
    // +x local, tourné de `yaw` : (cos yaw, -sin yaw) en (x, z).
    for (const i of items) expect(-Math.sin(i.yaw) * Math.sign(i.z)).toBeCloseTo(-1);
  });

  it('ne se posent que sur une place libre', () => {
    expect(streetItems(straight(), () => false)).toEqual([]);
    for (const i of streetItems(straight(), (x) => x > 1000)) expect(i.x).toBeGreaterThan(1000);
  });

  it('ne garent aucune voiture devant un abribus ni une station de vélos', () => {
    for (const stop of of('shelter', 'bixi')) {
      for (const c of cars) if (Math.sign(c.z) === Math.sign(stop.z)) expect(Math.abs(c.x - stop.x), stop.part).toBeGreaterThan(7);
    }
  });

  it('laissent des places vides : la file n’est pas continue', () => {
    const share = cars.length / ((2 * 2000) / 6);
    expect(share).toBeGreaterThan(0.3);
    expect(share).toBeLessThan(0.75);
    expect(new Set(cars.map((c) => c.color)).size).toBeGreaterThan(4);
  });

  it('donnent toujours la même rue', () => {
    expect(streetItems(straight(), () => true)).toEqual(items);
  });

  it('suivent la pente : sur le sol, inclinés comme la route', () => {
    for (const i of streetItems(straight(0.1), () => true)) {
      expect(i.y).toBeCloseTo(i.x * 0.1, 0);
      // +z local monte ou descend comme la route, selon qu'il regarde vers l'avant (+x) ou l'arrière.
      const rise = -Math.sin(i.pitch);
      expect(rise * Math.sign(Math.sin(i.yaw))).toBeCloseTo(Math.sin(Math.atan(0.1)));
    }
  });
});
