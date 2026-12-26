import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { drain } from '../../shared/util/background';
import { RoadSamples } from './road-samples';
import { ribbonSteps } from './world';
import { sideOf, WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);
const edge = layout.network.edges.get('montreal-pagnuelo')!;
const span = () => ({ from: 100, to: 120 });

describe('les bandes du bord de la route', () => {
  it('peuvent monter d’un bord à l’autre : la face d’une bordure rejoint la chaussée', () => {
    const geo = drain(ribbonSteps(layout, 5.6, 5.8, (lat) => (lat > 5.7 ? 0.2 : 0.03), 4, (e) => e === edge, span));
    const at = geo.getAttribute('position');
    const p = edge.pointAt(100);
    const road = layout.y(edge.altitudeAt(100), p.x, p.z);
    expect(at.getY(0) - road).toBeCloseTo(0.03, 4);
    expect(at.getY(1) - road).toBeCloseTo(0.2, 4);
  });

  it('gardent les mêmes sommets en partageant les points de l’axe entre les bandes', () => {
    // Les sommets comme ils se calculaient avant que les points de l'axe soient retenus : tout le réseau, deux bandes.
    const reference = (latA: number, latB: number, lift: number, stepM: number): number[] => {
      const out: number[] = [];
      for (const e of layout.edges) {
        if (e.def.surface === 'track') continue;
        const n = Math.max(1, Math.round(e.lengthM / stepM));
        for (let i = 0; i < n; i++) {
          const s0 = (i * e.lengthM) / n;
          const s1 = ((i + 1) * e.lengthM) / n;
          const mid = e.pointAt((s0 + s1) / 2);
          if (layout.underVelodrome(mid.x, mid.z)) continue;
          for (const s of [s0, s1]) {
            const p = e.pointAt(s);
            const side = sideOf(e.headingAt(s));
            const y = layout.y(e.altitudeAt(s), p.x, p.z);
            out.push(p.x + side.x * latA, y + lift, p.z + side.z * latA, p.x + side.x * latB, y + lift, p.z + side.z * latB);
          }
        }
      }
      return out;
    };
    const samples = new RoadSamples(layout);
    for (const [a, b, lift] of [[-5.6, 5.6, 0.03], [5.6, 8, 0.025], [-0.08, 0.08, 0.06]] as const) {
      const geo = drain(ribbonSteps(layout, a, b, lift, 4, undefined, undefined, samples));
      const got = Array.from(geo.getAttribute('position').array);
      const expected = Array.from(new Float32Array(reference(a, b, lift, 4)));
      expect(got.length).toBeGreaterThan(10_000);
      expect(got).toEqual(expected);
    }
  });
});
