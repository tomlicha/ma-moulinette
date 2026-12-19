import { describe, expect, it } from 'vitest';
import { fitCage, gridCage, subdivide, triangles, type Cage, type V3 } from './cage.ts';

/** Chaque arête (non orientée) et le nombre de faces qui la portent. */
function edgeUse(c: Cage) {
  const use = new Map<string, number>();
  for (const f of c.faces)
    for (let i = 0; i < f.length; i++) {
      const a = f[i]!;
      const b = f[(i + 1) % f.length]!;
      const k = a < b ? `${a},${b}` : `${b},${a}`;
      use.set(k, (use.get(k) ?? 0) + 1);
    }
  return use;
}

/** Volume signé d'une surface triangulée fermée (positif si les normales sortent). */
function volume(m: { positions: Float32Array; indices: Uint32Array }) {
  let v = 0;
  const p = m.positions;
  for (let i = 0; i < m.indices.length; i += 3) {
    const [a, b, c] = [m.indices[i]! * 3, m.indices[i + 1]! * 3, m.indices[i + 2]! * 3];
    v += (p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) - p[a + 1]! * (p[b]! * p[c + 2]! - p[b + 2]! * p[c]!) + p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!)) / 6;
  }
  return v;
}

const CUBE: Cage = {
  points: [
    [-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5],
    [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5],
  ],
  faces: [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [0, 4, 7, 3]],
};

/** Demi-grille 3 rangées × 4 colonnes : un tonneau, de l'avant (x = 0, z > 0) à l'arrière (x = 0, z < 0). */
const HALF: V3[][] = [0, 1, 2].map((r) => {
  const y = r * 0.1;
  const rad = 0.1 + 0.02 * (r === 1 ? 1 : 0);
  return [0, 1, 2, 3].map((c): V3 => {
    const a = (c / 3) * Math.PI; // 0 devant, π derrière
    return [rad * Math.sin(a), y, rad * Math.cos(a)];
  });
});

describe('gridCage', () => {
  const cage = gridCage(HALF);

  it('ferme la surface : chaque arête est portée par exactement deux faces', () => {
    for (const n of edgeUse(cage).values()) expect(n).toBe(2);
  });

  it('ne double pas les points du plan de symétrie', () => {
    // 3 rangées × (2 points sur l'axe + 2 de chaque côté)
    expect(cage.points.length).toBe(3 * 6);
  });

  it('oriente les faces vers l’extérieur', () => {
    expect(volume(triangles(cage))).toBeGreaterThan(0);
  });
});

describe('subdivide', () => {
  const smooth = subdivide(CUBE, 3);

  it('multiplie les faces par quatre à chaque niveau', () => {
    expect(smooth.faces.length).toBe(6 * 4 ** 3);
  });

  it('reste dans la cage', () => {
    for (const p of smooth.points) for (const v of p) expect(Math.abs(v)).toBeLessThanOrEqual(0.5);
  });

  it('arrondit : l’angle entre faces voisines se divise par deux à chaque niveau (moins de 8° après quatre)', () => {
    const smooth = subdivide(CUBE, 4);
    const normal = (f: number[]) => {
      const [a, b, c] = [smooth.points[f[0]!]!, smooth.points[f[1]!]!, smooth.points[f[2]!]!];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
      const l = Math.hypot(n[0]!, n[1]!, n[2]!);
      return n.map((x) => x / l);
    };
    const byEdge = new Map<string, number[][]>();
    for (const f of smooth.faces)
      for (let i = 0; i < f.length; i++) {
        const a = f[i]!;
        const b = f[(i + 1) % f.length]!;
        const k = a < b ? `${a},${b}` : `${b},${a}`;
        byEdge.set(k, [...(byEdge.get(k) ?? []), normal(f)]);
      }
    let worst = 0;
    for (const [n1, n2] of byEdge.values()) worst = Math.max(worst, Math.acos(Math.min(1, n1![0]! * n2![0]! + n1![1]! * n2![1]! + n1![2]! * n2![2]!)));
    expect((worst * 180) / Math.PI).toBeLessThan(8);
  });

  it('garde la symétrie d’une cage miroir', () => {
    const s = subdivide(gridCage(HALF), 3);
    const r = (v: number) => Math.round(v * 1e7) + 0; // + 0 : -0 devient 0
    const key = (p: V3) => `${r(p[0])},${r(p[1])},${r(p[2])}`;
    const all = new Set(s.points.map(key));
    for (const p of s.points) expect(all.has(key([-p[0], p[1], p[2]]))).toBe(true);
  });
});

describe('triangles', () => {
  it('donne une surface fermée aux normales sortantes', () => {
    const m = triangles(subdivide(CUBE, 2));
    expect(m.indices.length % 3).toBe(0);
    expect(volume(m)).toBeGreaterThan(0.3);
    expect(volume(m)).toBeLessThan(1);
  });
});

describe('fitCage', () => {
  it('fait passer la surface lissée par les points voulus (à 0,1 mm près)', () => {
    // Points voulus : les sommets du cube posés sur une sphère de 5 cm ; la surface lissée de la cage brute passe
    // nettement en dedans.
    const targets = CUBE.points.map((p): V3 => {
      const l = Math.hypot(...p);
      return [(p[0] / l) * 0.05, (p[1] / l) * 0.05, (p[2] / l) * 0.05];
    });
    const raw = subdivide({ ...CUBE, points: targets }, 4).points.slice(0, 8);
    expect(Math.hypot(...raw[0]!)).toBeLessThan(0.045);
    const fitted = subdivide(fitCage({ ...CUBE, points: targets }, 4), 4).points.slice(0, 8);
    fitted.forEach((p, i) => expect(Math.hypot(p[0] - targets[i]![0], p[1] - targets[i]![1], p[2] - targets[i]![2])).toBeLessThan(0.0001));
  });
});
