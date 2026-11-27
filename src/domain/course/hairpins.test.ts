import { describe, expect, it } from 'vitest';
import { findHairpins } from './hairpins';
import { Edge } from './network';

const a = { id: 'a', name: 'A', x: 0, z: 0, altitude: 0 };

describe('findHairpins', () => {
  it('trouve chaque épingle d’un lacet, son sommet et son sens', () => {
    // Trois branches de 600 m reliées par deux demi-tours serrés : à droite (z vers le sud), puis à gauche.
    const e = new Edge(
      { id: 'z', name: 'Z', from: 'a', to: 'b', plan: [[580, 0], [600, 15], [580, 30], [20, 30], [0, 45], [20, 60]], profile: [] },
      a,
      { ...a, id: 'b', x: 600, z: 60 },
    );
    const pins = findHairpins(e);
    expect(pins).toHaveLength(2);
    expect(pins.map((p) => p.turn)).toEqual([1, -1]);
    const apex = e.pointAt(pins[0]!.s);
    expect(apex.x).toBeGreaterThan(570);
    expect(Math.abs(apex.z - 15)).toBeLessThan(10);
  });

  it('ne voit pas d’épingle dans une courbe douce', () => {
    const e = new Edge({ id: 'c', name: 'C', from: 'a', to: 'b', plan: [[500, 100], [800, 400]], profile: [] }, a, { ...a, id: 'b', x: 900, z: 900 });
    expect(findHairpins(e)).toEqual([]);
  });
});
