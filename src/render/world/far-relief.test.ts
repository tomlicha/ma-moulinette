import { describe, expect, it } from 'vitest';
import { drain } from '../../shared/util/background';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import type * as THREE from 'three/webgpu';
import { farReliefMaterial } from './far-relief';
import { buildInventedMountainsSteps } from './invented-mountains';
import { buildRealMountainsSteps } from './real-mountains';
import { WinterMask } from './winter';
import { WorldLayout } from './world-layout';

describe('les montagnes de l’horizon', () => {
  const layout = new WorldLayout(COL_DES_ERABLES);
  const winter = WinterMask.of(layout, false);
  const material = farReliefMaterial(winter);
  const chain = drain(buildInventedMountainsSteps(layout, 64, material));
  const alpe = layout.regions.find((r) => r.def.id === 'alpe-dhuez')!;
  const real = drain(buildRealMountainsSteps(layout, alpe, material));
  const meshes: [string, THREE.Mesh][] = [['chaîne inventée', chain], ['massifs mesurés', real]];

  it.each(meshes)('%s : matière commune, couleur par sommet, sommets partagés', (_, mesh) => {
    expect(mesh.material).toBe(material);
    const g = mesh.geometry;
    expect(g.getIndex()).not.toBeNull();
    expect(g.getAttribute('farColor').count).toBe(g.getAttribute('position').count);
    expect(g.getAttribute('normal').count).toBe(g.getAttribute('position').count);
  });

  it('porte des prés en bas et des neiges sur les hauts sommets', () => {
    const c = real.geometry.getAttribute('farColor');
    let green = false;
    let snow = false;
    for (let i = 0; i < c.count; i++) {
      if (c.getY(i) > 2 * c.getZ(i)) green = true;
      if (c.getX(i) > 0.8 && c.getY(i) > 0.8 && c.getZ(i) > 0.8) snow = true;
    }
    expect(green).toBe(true);
    expect(snow).toBe(true);
  });
});
