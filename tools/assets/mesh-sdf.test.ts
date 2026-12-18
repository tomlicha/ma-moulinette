import { describe, expect, it } from 'vitest';
import { subdivide, triangles, type Cage, type V3 } from './cage.ts';
import { meshSdf } from './mesh-sdf.ts';

const R = 0.05;

/** Sphère de rayon R : un cube subdivisé quatre fois, projeté sur la sphère. */
function sphere() {
  const cube: Cage = {
    points: [
      [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
      [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
    ],
    faces: [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [0, 4, 7, 3]],
  };
  const s = subdivide(cube, 4);
  s.points = s.points.map((p): V3 => {
    const l = Math.hypot(...p);
    return [(p[0] / l) * R, (p[1] / l) * R, (p[2] / l) * R];
  });
  return triangles(s);
}

describe('meshSdf', () => {
  const sdf = meshSdf(sphere(), [-0.11, -0.19, -0.15], [0.11, 0.15, 0.15], 0.001);

  it('négative dedans, de la profondeur sous la surface (arrondie au cœur, où la distance fait une pointe)', () => {
    expect(sdf(0, 0, 0)).toBeLessThan(-R + 0.004);
    expect(Math.abs(sdf(0.035, 0, 0) + (R - 0.035))).toBeLessThan(0.0005);
  });

  it('positive dehors, de la distance à la surface', () => {
    expect(sdf(0.1, 0, 0)).toBeCloseTo(0.1 - R, 3);
    expect(sdf(0, 0.12, 0.05)).toBeCloseTo(Math.hypot(0.12, 0.05) - R, 3);
  });

  it('juste hors de la grille : toujours positive et croissante', () => {
    const a = sdf(0.2, 0, 0);
    expect(a).toBeGreaterThan(0.1);
    expect(sdf(0.3, 0, 0)).toBeGreaterThan(a);
  });

  it('nulle sur la surface, à 0,3 mm près', () => {
    for (let i = 0; i < 200; i++) {
      const u = 2 * ((i * 0.618034) % 1) - 1;
      const t = i * 2.39996;
      const r = Math.sqrt(1 - u * u);
      expect(Math.abs(sdf(R * r * Math.cos(t), R * u, R * r * Math.sin(t)))).toBeLessThan(0.0003);
    }
  });

  it('continue : deux lectures à 0,1 mm d’écart diffèrent de moins de 0,15 mm', () => {
    for (let x = -0.08; x < 0.08; x += 0.0001) {
      const d = Math.abs(sdf(x + 0.0001, 0.013, 0.007) - sdf(x, 0.013, 0.007));
      expect(d).toBeLessThan(0.00015);
    }
  });

  it('se construit en moins de 30 s sur une boîte de tête au pas de 1 mm', () => {
    const t0 = performance.now();
    meshSdf(sphere(), [-0.11, -0.19, -0.15], [0.11, 0.15, 0.15], 0.001);
    expect(performance.now() - t0).toBeLessThan(30_000);
  }, 60_000);
});
