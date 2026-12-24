import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { drain } from '../../shared/util/background';
import { ribbonSteps } from './world';
import { WorldLayout } from './world-layout';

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
});
