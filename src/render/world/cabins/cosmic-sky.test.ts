import { describe, expect, it } from 'vitest';
import { buildCosmicSky } from './cosmic-sky';
import { createTones, DAY } from '../../core/ambiance';

describe('ciel cosmique', () => {
  it('ne se dessine que pendant un trajet', () => {
    const sky = buildCosmicSky(createTones(DAY));
    expect(sky.mesh.visible).toBe(false);
    sky.set(0.5, 0);
    expect(sky.mesh.visible).toBe(true);
    sky.set(0, 0);
    expect(sky.mesh.visible).toBe(false);
  });

  it('se peint après le monde, au fond : rien n’est calculé sous le relief ni sous la cabine', () => {
    const { mesh } = buildCosmicSky(createTones(DAY));
    const material = mesh.material as unknown as { depthTest: boolean; depthWrite: boolean; vertexNode: unknown };
    expect(mesh.renderOrder).toBeGreaterThan(0);
    expect(material.depthTest).toBe(true);
    expect(material.depthWrite).toBe(false);
    // Posé sur le plan du fond : le relief lointain, au-delà du rayon de la voûte, reste devant.
    expect(material.vertexNode).not.toBeNull();
  });
});
