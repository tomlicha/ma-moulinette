import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { faceted, painted, speckled } from './geometry-utils';

/** Une icosphère à facettes, peinte en blanc (facteur 1 partout) : la couleur lue est le facteur de nuance. */
const ball = () => painted(faceted(new THREE.IcosahedronGeometry(1, 2)), () => 1);
const factors = (g: THREE.BufferGeometry) => Array.from(g.getAttribute('color').array as Float32Array).filter((_, i) => i % 3 === 0);

describe('speckled : une nuance par facette', () => {
  it('donne le même facteur aux trois sommets d’un triangle', () => {
    const f = factors(speckled(ball(), 0.2, 3));
    for (let t = 0; t < f.length; t += 3) {
      expect(f[t + 1]).toBe(f[t]);
      expect(f[t + 2]).toBe(f[t]);
    }
  });

  it('tire les mêmes nuances pour une même graine, d’autres pour une autre graine', () => {
    expect(factors(speckled(ball(), 0.2, 3))).toEqual(factors(speckled(ball(), 0.2, 3)));
    expect(factors(speckled(ball(), 0.2, 3))).not.toEqual(factors(speckled(ball(), 0.2, 4)));
  });

  it('reste dans [1 − amount, 1 + amount] et vaut 1 en moyenne', () => {
    const f = factors(speckled(ball(), 0.2, 3));
    for (const k of f) {
      expect(k).toBeGreaterThanOrEqual(0.8 - 1e-6);
      expect(k).toBeLessThanOrEqual(1.2 + 1e-6);
    }
    expect(f.reduce((a, b) => a + b, 0) / f.length).toBeCloseTo(1, 1);
    expect(Math.abs(f.reduce((a, b) => a + b, 0) / f.length - 1)).toBeLessThan(0.03);
  });

  it('laisse intacte une géométrie sans couleur', () => {
    const g = faceted(new THREE.IcosahedronGeometry(1, 1));
    expect(speckled(g, 0.2, 3).getAttribute('color')).toBeUndefined();
  });
});
