import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { describe, expect, it } from 'vitest';
import { BIKE_NODE } from '../../src/render/core/asset-contract.ts';
import { BIKE_FIT } from './bike.ts';

async function nodes() {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(new URL('../../src/assets/bike.glb', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
  return new Map(doc.getRoot().listNodes().map((n) => [n.getName(), n]));
}

describe('bike.glb', () => {
  it('chaque pédale pivote sur son axe : nœud à la cote de la manivelle, sans échelle de compression', async () => {
    const all = await nodes();
    for (const [name, side] of [[BIKE_NODE.pedalL, 1], [BIKE_NODE.pedalR, -1]] as const) {
      const n = all.get(name)!;
      const [x, y, z] = n.getTranslation();
      expect(x).toBeCloseTo(side * BIKE_FIT.pedalHalfWidth, 4);
      expect(y).toBeCloseTo(side * BIKE_FIT.crankLength, 4);
      expect(z).toBeCloseTo(0, 4);
      expect(n.getScale()).toEqual([1, 1, 1]);
    }
  });
});
