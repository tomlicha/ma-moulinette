import { describe, expect, it } from 'vitest';
import type { Course } from '../course/course';
import { DEFAULT_RIDER } from '../sim/physics';
import { Ride } from '../sim/ride';
import { anchorM, helpFor, type Mate } from './elastic';

const p = (distanceM: number): Mate => ({ distanceM, pedalling: true });
const stopped = (distanceM: number): Mate => ({ distanceM, pedalling: false });

describe('anchorM : le gros du groupe', () => {
  it('à trois et plus, le milieu : un échappé ne tracte personne', () => {
    expect(anchorM(p(0), [p(100), p(900)])).toBe(100);
    expect(anchorM(p(900), [p(0), p(100)])).toBe(100);
  });

  it('à deux, celui de devant', () => {
    expect(anchorM(p(0), [p(200)])).toBe(200);
    expect(anchorM(p(200), [p(0)])).toBe(200);
  });

  it('seuls comptent ceux qui pédalent ; à moins de deux, personne n’ancre', () => {
    expect(anchorM(p(0), [stopped(500), stopped(900)])).toBeUndefined();
    expect(anchorM(p(0), [p(40), stopped(900)])).toBe(40);
  });

  it('coupés en deux et deux : la plus en arrière des deux du milieu, la paire de derrière n’est pas aidée', () => {
    expect(anchorM(p(0), [p(5), p(300), p(310)])).toBe(5);
  });
});

describe('helpFor : l’aide', () => {
  it('rien jusqu’à 30 m de retard, puis de plus en plus, jusqu’à +50 % à 100 m', () => {
    expect(helpFor(0, 30, false)).toBe(0);
    expect(helpFor(0, 65, false)).toBeCloseTo(0.25);
    expect(helpFor(0, 100, false)).toBe(0.5);
    expect(helpFor(0, 4000, false)).toBe(0.5);
  });

  it('devant le groupe : ni aide ni frein', () => {
    expect(helpFor(100, 0, false)).toBe(0);
    expect(helpFor(100, undefined, false)).toBe(0);
  });

  it('à deux, au-delà de 150 m l’autre est parti', () => {
    expect(helpFor(0, 150, true)).toBe(0.5);
    expect(helpFor(0, 151, true)).toBe(0);
  });
});

describe('l’élastique sur la route', () => {
  const climb: Course = { name: 'côte à 6 %', lengthM: 1e6, gradeAt: () => 6, altitudeAt: (d: number) => d * 0.06 };
  const rider = { ...DEFAULT_RIDER, massKg: 78 };
  /** L'écart, après 20 min en côte à 6 %, entre un coureur à 210 W et un second à `weakW`. */
  const gapAfter = (weakW: number) => {
    const strong = new Ride(climb, rider);
    const weak = new Ride(climb, rider);
    let s = 0;
    let w = 0;
    for (let t = 0; t < 1200; t++) {
      const h = helpFor(w, anchorM(p(w), [p(s)]), true);
      s = strong.advance(1, 210).distanceM;
      w = weak.advance(1, weakW * (1 + h)).distanceM;
    }
    return s - w;
  };

  it('à poids égal, +50 % tient 140 W dans la roue de 210 W, à une centaine de mètres', () => {
    expect(gapAfter(140)).toBeGreaterThan(90);
    expect(gapAfter(140)).toBeLessThan(110);
  });

  it('175 W face à 210 W se stabilise vers 60 m', () => {
    expect(gapAfter(175)).toBeGreaterThan(45);
    expect(gapAfter(175)).toBeLessThan(70);
  });
});
