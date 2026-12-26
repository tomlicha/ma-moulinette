import { describe, expect, it } from 'vitest';
import { ShoreLine, shoreDistance } from './shore';

/** Suite pseudo-aléatoire fixe, pour ne pas dépendre d'un autre module. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
    return a / 4294967296;
  };
}

describe('ShoreLine', () => {
  it('mesure la distance au contour comme shoreDistance, au bit près', () => {
    const rand = rng(7);
    for (let lake = 0; lake < 12; lake++) {
      // Un contour étoilé, de plus en plus découpé, loin de l'origine comme les lacs du monde.
      const n = 5 + lake * 9;
      const cx = (rand() - 0.5) * 20000;
      const cz = (rand() - 0.5) * 20000;
      const shore: [number, number][] = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const r = 80 + rand() * 400;
        shore.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
      }
      // Un point doublé, un côté de longueur nulle : le calcul ne doit pas diviser par zéro.
      if (lake % 3 === 0) shore.splice(2, 0, [...shore[1]!]);
      const line = new ShoreLine(shore);
      for (let k = 0; k < 400; k++) {
        const x = cx + (rand() - 0.5) * 1400;
        const z = cz + (rand() - 0.5) * 1400;
        expect(Object.is(line.distance(x, z), shoreDistance(shore, x, z)), `${lake}:${k}`).toBe(true);
      }
    }
  });
});
