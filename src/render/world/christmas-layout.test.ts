import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { drain } from '../../shared/util/background';
import { christmasLayout, christmasLayoutSteps } from './christmas-layout';
import { groundJunctions } from './junctions';
import { WorldLayout } from './world-layout';

describe('christmasLayoutSteps', () => {
  const layout = drain(WorldLayout.build(COL_DES_ERABLES));

  it('rend la main en chemin sur une grande route, pas seulement entre deux routes', () => {
    const steps = christmasLayoutSteps(layout, []);
    let pauses = 0;
    let r = steps.next();
    while (!r.done) {
      pauses++;
      r = steps.next();
    }
    const out = r.value;
    const perRoad = layout.edges.length + groundJunctions(layout).length;
    // Chaque place essayée qui compte (un arbre, une canne, un bonhomme, un cadeau) se paie ; une pause toutes les 24.
    expect(pauses).toBeGreaterThan(perRoad + Math.floor(out.trees.length / 24));
  });

  it('place les mêmes choses d\'une façon comme de l\'autre (la version d\'un bloc est la même)', () => {
    const [a, b] = [christmasLayoutSteps(layout, []), christmasLayout(layout, [])];
    expect(drain(a)).toEqual(b);
  });
});
