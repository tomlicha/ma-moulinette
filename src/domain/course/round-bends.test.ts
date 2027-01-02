import { describe, expect, it } from 'vitest';
import { bendRadius, roundBends } from './round-bends';
import { WORLDS } from './courses/worlds';

type Pt = [number, number];
const tightest = (pts: readonly (readonly [number, number])[]) => Math.min(...pts.map((_, i) => bendRadius(pts, i)));
const corner: Pt[] = [...Array.from({ length: 30 }, (_, i): Pt => [i * 2, 0]), ...Array.from({ length: 30 }, (_, i): Pt => [58, (i + 1) * 2])];

describe('roundBends', () => {
  it('ouvre un coude à angle droit, bouts inchangés', () => {
    const out = roundBends(corner, 12);
    expect(tightest(corner)).toBeLessThan(5);
    expect(tightest(out)).toBeGreaterThanOrEqual(11);
    expect(out[0]).toEqual(corner[0]);
    expect(out.at(-1)).toEqual(corner.at(-1));
  });

  it('ne touche pas à un tracé déjà souple', () => {
    const line: Pt[] = Array.from({ length: 20 }, (_, i) => [i * 3, 0]);
    expect(roundBends(line, 12)).toEqual(line);
  });

  it('hors les épingles de l’Alpe, aucune route du jeu ne tourne en cassure', () => {
    const tight: string[] = [];
    for (const edge of WORLDS.edges.values()) {
      if (edge.isLift || edge.def.path || edge.def.numberedHairpins) continue;
      for (let s = 5; s <= edge.lengthM - 5; s += 2) {
        const turn = edge.headingAt(s + 5) - edge.headingAt(s - 5);
        const deg = (Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) * 180) / Math.PI;
        if (deg > 65) {
          tight.push(`${edge.id} à ${s} m : ${deg.toFixed(0)}°`);
          break;
        }
      }
    }
    expect(tight).toEqual([]);
  });
});

/** Le calcul d'origine, point par point, gardé ici pour prouver que `roundBends` rend exactement les mêmes points. */
function roundBendsReference(pts: readonly Pt[], minRadiusM: number): Pt[] {
  const out = [...pts];
  const last = out.length - 1;
  let check: Iterable<number> = out.keys();
  for (let pass = 0; pass < 300; pass++) {
    const moving = new Set<number>();
    for (const i of check) {
      if (i <= 0 || i >= last || bendRadius(out, i) >= minRadiusM) continue;
      for (let j = Math.max(1, i - 2); j <= Math.min(last - 1, i + 2); j++) moving.add(j);
    }
    if (!moving.size) break;
    const next = [...moving].map((i): [number, Pt] => {
      const [p, q, r] = [out[i - 1]!, out[i]!, out[i + 1]!];
      return [i, [q[0] / 2 + (p[0] + r[0]) / 4, q[1] / 2 + (p[1] + r[1]) / 4]];
    });
    const touched = new Set<number>();
    for (const [i, point] of next) {
      out[i] = point;
      for (let j = i - 16; j <= i + 16; j++) touched.add(j);
    }
    check = touched;
  }
  return out;
}

describe('roundBends : mêmes points que le calcul d’origine', () => {
  // Générateur pseudo-aléatoire fixe (mulberry32) : les tracés d'essai sont les mêmes à chaque lancement.
  const rng = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const walk = (seed: number, n: number, turn: number, step: number): Pt[] => {
    const r = rng(seed);
    let [x, z, h] = [0, 0, 0];
    return Array.from({ length: n }, (): Pt => {
      h += (r() - 0.5) * turn;
      x += Math.cos(h) * step * (0.5 + r());
      z += Math.sin(h) * step * (0.5 + r());
      return [x, z];
    });
  };
  const cases: [string, Pt[]][] = [
    ['coude droit', corner],
    ['ligne', Array.from({ length: 50 }, (_, i): Pt => [i * 3, 0])],
    ['deux points', [[0, 0], [10, 3]]],
    ['trois points en épingle', [[0, 0], [20, 0], [0, 1]]],
    ...[1, 2, 3, 4, 5, 6].map((k): [string, Pt[]] => [`marche sinueuse ${k}`, walk(k, 300 + k * 90, 0.4 + k * 0.25, 2 + k)]),
    ['zigzag', Array.from({ length: 120 }, (_, i): Pt => [i * 2, i % 2 ? 6 : -6])],
    ['épingles en série', Array.from({ length: 400 }, (_, i): Pt => [Math.cos(i / 6) * 40 + i * 0.7, Math.sin(i / 6) * 40])],
  ];
  it.each(cases)('%s', (_name, pts) => {
    expect(roundBends(pts, 12)).toEqual(roundBendsReference(pts, 12));
  });
  it('les routes du jeu : mêmes points avec le rayon du jeu et un rayon plus grand', () => {
    for (const r of [12, 25]) for (const [, pts] of cases.slice(4, 10)) expect(roundBends(pts, r)).toEqual(roundBendsReference(pts, r));
  });
});
