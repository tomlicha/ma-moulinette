import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { drain } from '../../shared/util/background';
import { farReliefMaterial } from './far-relief';
import { buildRealMountainsSteps } from './real-mountains';
import { WinterMask } from './winter';
import { WorldLayout } from './world-layout';

describe('buildRealMountainsSteps', () => {
  const layout = drain(WorldLayout.build(COL_DES_ERABLES));
  const material = farReliefMaterial(WinterMask.of(layout, true));
  const regions = layout.regions.filter((r) => r.terrain.length);

  it('place et colore chaque sommet que cite un triangle, sans en laisser un à l\'origine', () => {
    // Seuls les sommets des mailles gardées sont calculés : un sommet cité qu'on oublierait resterait à (0, 0, 0), noir.
    expect(regions.length).toBeGreaterThan(0);
    for (const real of regions) {
      const g = drain(buildRealMountainsSteps(layout, real, material)).geometry;
      const pos = g.getAttribute('position').array as Float32Array;
      const col = g.getAttribute('farColor').array as Float32Array;
      const idx = g.getIndex()!.array;
      expect(idx.length).toBeGreaterThan(3000);
      for (const v of new Set(idx)) {
        expect(Number.isFinite(pos[v * 3]! + pos[v * 3 + 1]! + pos[v * 3 + 2]!)).toBe(true);
        expect(pos[v * 3] !== 0 || pos[v * 3 + 2] !== 0, `sommet ${v} de ${real.def.id} resté à l'origine`).toBe(true);
        expect(col[v * 3]! + col[v * 3 + 1]! + col[v * 3 + 2]!, `sommet ${v} de ${real.def.id} sans couleur`).toBeGreaterThan(0);
      }
    }
  });

  it('refait le même maillage à chaque appel', () => {
    const real = regions[0]!;
    const a = drain(buildRealMountainsSteps(layout, real, material)).geometry;
    const b = drain(buildRealMountainsSteps(layout, real, material)).geometry;
    for (const name of ['position', 'farColor', 'normal']) {
      const x = a.getAttribute(name).array as Float32Array;
      const y = b.getAttribute(name).array as Float32Array;
      expect(Buffer.from(x.buffer, x.byteOffset, x.byteLength).equals(Buffer.from(y.buffer, y.byteOffset, y.byteLength)), name).toBe(true);
    }
  });
});
