import { describe, expect, it } from 'vitest';
import { validateNetwork } from '../network';
import { findHairpins } from '../hairpins';
import { ALPE_DHUEZ } from './alpe-dhuez';

const road = ALPE_DHUEZ.edges.get('alpe-d211')!;

describe("Alpe d'Huez", () => {
  it('passe le contrôle de cohérence, avec ses propres règles de pente et de lacets', () => {
    expect(validateNetwork(ALPE_DHUEZ)).toEqual([]);
  });

  it('a la longueur et les altitudes de la vraie montée, du Bourg-d’Oisans à la station', () => {
    expect(road.lengthM).toBeGreaterThan(14_400);
    expect(road.lengthM).toBeLessThan(14_900);
    expect(road.altitudeAt(0)).toBeCloseTo(717, -1);
    expect(road.altitudeAt(road.lengthM)).toBeGreaterThan(1830);
    expect(road.altitudeAt(road.lengthM)).toBeLessThan(1850);
  });

  it('a ses 21 virages, numérotés sur place, de plus en plus haut', () => {
    expect(ALPE_DHUEZ.def.numberedHairpins).toBe(true);
    const pins = findHairpins(road);
    expect(pins).toHaveLength(21);
    const alts = pins.map((h) => road.altitudeAt(h.s));
    for (let i = 1; i < alts.length; i++) expect(alts[i]).toBeGreaterThan(alts[i - 1]!);
    // Le virage 21 vers 800 m, le virage 1 sous la station.
    expect(alts[0]).toBeGreaterThan(760);
    expect(alts[0]).toBeLessThan(850);
    expect(alts[20]).toBeGreaterThan(1650);
    expect(alts[20]).toBeLessThan(1780);
  });

  it('monte à plus de 10 % par endroits, jamais au-delà de 14 %, et ne redescend pas en route', () => {
    let steepest = 0;
    let lowest = Infinity;
    for (let s = 0; s <= road.lengthM; s += 5) {
      const g = road.gradePctAt(s);
      steepest = Math.max(steepest, g);
      lowest = Math.min(lowest, g);
    }
    expect(steepest).toBeGreaterThan(11);
    expect(steepest).toBeLessThanOrEqual(14);
    expect(lowest).toBeGreaterThan(-3);
  });

  it('le deuxième kilomètre de la montée est le plus raide, à environ 10 %', () => {
    const km = (k: number) => (road.altitudeAt((k + 1) * 1000) - road.altitudeAt(k * 1000)) / 10;
    expect(km(2)).toBeGreaterThan(9.5);
    expect(km(2)).toBeLessThan(11);
  });

  it('se fait en aller-retour : montée puis descente, sur la même route', () => {
    const course = ALPE_DHUEZ.course('alpe-dhuez')!;
    expect(ALPE_DHUEZ.courseLegs(course).map((l) => l.forward)).toEqual([true, false]);
    const stats = ALPE_DHUEZ.courseStats(course);
    expect(stats.lengthM).toBeCloseTo(2 * road.lengthM, 3);
    expect(stats.climbM).toBeGreaterThan(1100);
    expect(stats.climbM).toBeLessThan(1180);
  });
});
