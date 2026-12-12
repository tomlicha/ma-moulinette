import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { MeshBuilder, oval, polyline } from './mesh.ts';

describe('balayage', () => {
  // Une bande plate (2 mm d'épaisseur, 20 mm de large) le long d'un chemin vertical.
  const band = (frontAt?: (s: number, p: Vector3) => Vector3) => {
    const b = new MeshBuilder();
    b.sweep({
      path: polyline([new Vector3(0, 0, 0), new Vector3(0, -0.1, 0)], 0),
      ds: 0.01,
      radial: 8,
      front: new Vector3(0, 0, 1),
      frontAt,
      section: (_s, th) => oval(th, 0.001, 0.001, 0.01, 0.01, 6),
      region: 0,
    });
    const xs = b.positions.filter((_, i) => i % 3 === 0);
    const zs = b.positions.filter((_, i) => i % 3 === 2);
    return { x: Math.max(...xs) - Math.min(...xs), z: Math.max(...zs) - Math.min(...zs) };
  };

  it('sans orientation donnée, l’épaisseur suit la direction « avant » de départ', () => {
    const { x, z } = band();
    expect(z).toBeCloseTo(0.002, 4);
    expect(x).toBeCloseTo(0.02, 4);
  });

  it('`frontAt` oriente chaque section : la bande se couche selon la direction donnée', () => {
    const { x, z } = band(() => new Vector3(1, 0, 0));
    expect(x).toBeCloseTo(0.002, 4);
    expect(z).toBeCloseTo(0.02, 4);
  });
});
