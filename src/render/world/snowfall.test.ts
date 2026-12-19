import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { Snowfall, SNOWFLAKES } from './snowfall';

describe('Snowfall', () => {
  it('ne se dessine pas là où il ne neige pas', () => {
    const s = new Snowfall(SNOWFLAKES.low);
    s.update(new THREE.Vector3(0, 10, 0), 0);
    expect(s.mesh.visible).toBe(false);
  });

  it('neige autour de la caméra, d’autant plus fort que l’hiver est entier', () => {
    const s = new Snowfall(SNOWFLAKES.high);
    const cam = new THREE.Vector3(1500, 40, 4200);
    s.update(cam, 0.6);
    expect(s.mesh.visible).toBe(true);
    expect(s.intensity).toBeCloseTo(0.6);
    expect(s.center.equals(cam)).toBe(true);
    expect(s.mesh.count).toBe(SNOWFLAKES.high);
    expect(s.mesh.frustumCulled).toBe(false);
    expect(s.mesh.castShadow).toBe(false);
  });

  it('prend moins de flocons en qualité basse', () => {
    expect(SNOWFLAKES.low).toBeLessThan(SNOWFLAKES.high);
  });
});
