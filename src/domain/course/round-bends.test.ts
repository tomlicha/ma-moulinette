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
