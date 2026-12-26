import { describe, expect, it } from 'vitest';
import { fairCurve } from './fair-curve';
import { WORLDS } from './courses/worlds';
import type { Edge } from './network';

type Pt = [number, number];

/** Rayon à 60° d'ouverture, relevé grossièrement : une cassure tous les 15°. */
const polygon: Pt[] = [[-100, 0], ...Array.from({ length: 5 }, (_, i): Pt => [60 * Math.sin((i * 15 * Math.PI) / 180), 60 * (1 - Math.cos((i * 15 * Math.PI) / 180))])];
polygon.push([polygon.at(-1)![0] + 50, polygon.at(-1)![1] + 87]);

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const headings = (pts: readonly (readonly [number, number])[]) => pts.slice(1).map((p, i) => Math.atan2(p[1] - pts[i]![1], p[0] - pts[i]![0]));
/** Plus forte rotation du cap d'un pas au suivant, en degrés. */
const sharpest = (pts: readonly (readonly [number, number])[]) => {
  const h = headings(pts);
  return Math.max(...h.slice(1).map((v, i) => (Math.abs(wrap(v - h[i]!)) * 180) / Math.PI));
};

/** Les fois où un cycliste à 30 km/h se relève de 2° ou plus puis se recouche, dans un même virage. */
function straightenings(e: Edge): number {
  const v = 30 / 3.6;
  const stepM = 0.5;
  let lean = 0;
  let side = 0;
  let peak = 0;
  let low = Infinity;
  let count = 0;
  for (let s = stepM; s < e.lengthM; s += stepM) {
    const k = wrap(e.smoothHeadingAt(s) - e.smoothHeadingAt(s - stepM)) / stepM;
    const target = Math.min(18, (0.6 * Math.atan((v * v * Math.abs(k)) / 9.81) * 180) / Math.PI) * Math.sign(k);
    lean += (target - lean) * (1 - Math.exp((-stepM / v) * 6));
    const a = Math.abs(lean);
    const now = a < 0.3 ? 0 : Math.sign(lean);
    if (now !== side) [side, peak, low] = [now, 0, Infinity];
    if (low === Infinity) {
      if (a > peak) peak = a;
      else if (a < peak - 2) low = a;
    } else if (a < low) low = a;
    else if (a > low + 2) [count, peak, low] = [count + 1, a, Infinity];
  }
  return count;
}

describe('fairCurve', () => {
  it('fond les cassures en une seule courbe', () => {
    expect(sharpest(polygon)).toBeGreaterThan(14);
    expect(sharpest(fairCurve(polygon, 2.5))).toBeLessThan(5);
  });

  it('garde les bouts, leur cap, et reste près du tracé', () => {
    const out = fairCurve(polygon, 2.5);
    expect(Math.hypot(out[0]![0] - polygon[0]![0], out[0]![1] - polygon[0]![1])).toBeLessThan(1e-4);
    expect(Math.hypot(out.at(-1)![0] - polygon.at(-1)![0], out.at(-1)![1] - polygon.at(-1)![1])).toBeLessThan(1e-4);
    expect(headings(out)[0]).toBeCloseTo(0, 6);
    const far = (p: Pt) => Math.min(...out.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1])));
    expect(Math.max(...polygon.map(far))).toBeLessThan(3);
  });

  it('dans les virages du jeu, le cycliste ne se relève presque jamais au milieu', () => {
    let total = 0;
    for (const edge of WORLDS.edges.values()) if (!edge.isLift && !edge.def.path) total += straightenings(edge);
    // Restent de vraies reprises (deux courbes séparées par un bout droit). Sans lissage : plus de 100.
    expect(total).toBeLessThanOrEqual(10);
  });
});
