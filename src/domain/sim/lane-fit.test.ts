import { describe, expect, it } from 'vitest';
import { LEFT_LIMIT_M, RIGHT_EDGE_M, fitLanes } from './lane-fit';

/** Coureurs numérotés à partir de 1, à la place `base` ; `links` : [doubleur, doublé]. Places arrondies au cm. */
const fit = (base: number[], links: [number, number][]) => {
  const passing = new Map<number, Set<number>>();
  for (const [passer, passed] of links) passing.set(passer, (passing.get(passer) ?? new Set()).add(passed));
  const out = fitLanes(new Map(base.map((v, i) => [i + 1, v])), passing);
  return base.map((_, i) => Math.round(out.get(i + 1)! * 100) / 100);
};

describe('fitLanes', () => {
  it('laisse à sa place qui ne double personne', () => expect(fit([-1.6, -0.96], [])).toEqual([-1.6, -0.96]));

  it('déporte le doubleur d’un pas', () => expect(fit([-1.6, -1.6], [[1, 2]])).toEqual([-0.5, -1.6]));

  it('serre le doublé à droite quand la ligne centrale est atteinte', () => expect(fit([-1.6, -0.96], [[1, 2]])).toEqual([-0.4, -1.5]));

  it('tient à trois de front', () => expect(fit([-1.6, -1.6, -1.6], [[1, 2], [2, 3]])).toEqual([-0.4, -1.5, -2.6]));

  it('répartit à six, sans sortir de la voie', () =>
    expect(fit(Array(6).fill(-1.6), [[1, 2], [2, 3], [3, 4], [4, 5], [5, 6]])).toEqual([-0.4, -0.9, -1.4, -1.9, -2.4, -2.9]));

  it('ne boucle pas sur deux coureurs qui se doublent l’un l’autre', () => {
    for (const v of fit([-1.6, -1.6], [[1, 2], [2, 1]])) {
      expect(v).toBeLessThanOrEqual(LEFT_LIMIT_M);
      expect(v).toBeGreaterThanOrEqual(RIGHT_EDGE_M);
    }
  });
});
