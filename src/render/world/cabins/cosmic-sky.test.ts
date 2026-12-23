import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { buildCosmicSky } from './cosmic-sky';
import { createTones, DAY } from '../../core/ambiance';
import { forwardOf } from '../world-layout';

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

  it('tourne avec le départ : la Voie lactée et les étoiles filantes sont devant', () => {
    const sky = buildCosmicSky(createTones(DAY));
    const heading = 1.1;
    sky.set(1, heading);
    const ahead = new THREE.Vector3(0, 0, -1).applyEuler(sky.mesh.rotation);
    const f = forwardOf(heading);
    expect(ahead.x).toBeCloseTo(f.x, 6);
    expect(ahead.z).toBeCloseTo(f.z, 6);
  });

  it('un ciel épuré : un fond, des étoiles, des étoiles filantes, et rien d’autre', () => {
    const { mesh } = buildCosmicSky(createTones(DAY));
    expect(mesh.children.map((o) => o.name)).toEqual(['étoiles', 'étoiles filantes']);
  });
});
