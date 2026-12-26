import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { drain } from '../../shared/util/background';
import { createTones, DAY } from '../core/ambiance';
import { buildSkyRoadSteps } from './sky-road';
import { WorldLayout } from './world-layout';

/** Empreinte d'une suite de nombres (FNV-1a sur leurs valeurs arrondies au millimètre). */
function fingerprint(values: ArrayLike<number>): string {
  let h = 2166136261;
  for (let i = 0; i < values.length; i++) h = Math.imul(h ^ (Math.round(values[i]! * 1000) | 0), 16777619) >>> 0;
  return h.toString(16).padStart(8, '0');
}

describe('buildSkyRoadSteps', () => {
  const layout = drain(WorldLayout.build(COL_DES_ERABLES));
  const tones = createTones(DAY);

  it('rend la main plus d\'une fois par route : le ruban d\'une longue route se construit par tranches', () => {
    const steps = buildSkyRoadSteps(layout, tones);
    let pauses = 0;
    let r = steps.next();
    while (!r.done) {
      pauses++;
      r = steps.next();
    }
    // Un ruban compte un pas tous les 4 m ; une pause toutes les 8 pas, soit 32 m de route.
    const metres = layout.skyEdges.reduce((n, e) => n + e.lengthM, 0);
    expect(pauses).toBeGreaterThan(metres / 32 / 2);
  });

  it('commence au bord de la Gare céleste : le ruban ne traverse pas le plancher de la cabine', () => {
    const road = drain(buildSkyRoadSteps(layout, tones)).group.children[0] as THREE.Mesh;
    const lift = layout.lifts.find((l) => !l.def.lift!.cable)!;
    const top = layout.y(lift.to.altitude, lift.to.x, lift.to.z);
    const pos = road.geometry.getAttribute('position');
    let nearest = Infinity;
    for (let i = 0; i < pos.count; i++) {
      // Le ruban à hauteur de la Gare (la Grande Plongée, elle, passe bien plus bas).
      if (Math.abs(pos.getY(i) - top) < 3) nearest = Math.min(nearest, Math.hypot(pos.getX(i) - lift.to.x, pos.getZ(i) - lift.to.z));
    }
    expect(nearest).toBeGreaterThan(11);
    expect(nearest).toBeLessThan(14);
  });

  it('dessine toujours le même ruban', () => {
    const road = drain(buildSkyRoadSteps(layout, tones)).group.children[0] as THREE.Mesh;
    const g = road.geometry;
    expect(g.getAttribute('position').count).toBe(EXPECTED.count);
    expect(['position', 'normal', 'color', 'glowK', 'along'].map((n) => fingerprint(g.getAttribute(n).array))).toEqual(EXPECTED.prints);
  });
});

/** Relevé avant la découpe en tranches, repris quand l'Arche a commencé au bord de la Gare (23 décembre 2026), puis avec le relief à 2,5 (essai du 25). */
const EXPECTED = { count: 237672, prints: ['66726d33', '309952c1', 'cf51949d', '608c9945', '746dcda2'] };
