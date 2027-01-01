import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { describe, expect, it } from 'vitest';
import { BIKE_NODE } from '../../src/render/core/asset-contract.ts';
import { BIKE_FIT } from './bike.ts';

async function nodes(file = 'bike') {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(new URL(`../../src/assets/${file}.glb`, import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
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

describe('bike-tri.glb', () => {
  it('les options sont des nœuds à part, que le jeu montre ou cache : roues (rayons, bâtons, pleine) et bidons', async () => {
    const all = await nodes('bike-tri');
    const children = (name: string) => all.get(name)!.listChildren().map((n) => n.getName());
    expect(children(BIKE_NODE.frontWheel)).toEqual([`${BIKE_NODE.frontWheel}_body`, BIKE_NODE.frontSpokes, BIKE_NODE.frontBatons]);
    expect(children(BIKE_NODE.rearWheel)).toEqual([`${BIKE_NODE.rearWheel}_body`, BIKE_NODE.rearSpokes, BIKE_NODE.rearDisc]);
    for (const name of [BIKE_NODE.frontBottle, BIKE_NODE.rearBottle]) expect(all.has(name), name).toBe(true);
  });

  it('porte les appuis des prolongateurs, et les mêmes pédales que le vélo de route', async () => {
    const all = await nodes('bike-tri');
    for (const name of [BIKE_NODE.padL, BIKE_NODE.padR, BIKE_NODE.gripL, BIKE_NODE.gripR, BIKE_NODE.saddle]) expect(all.has(name), name).toBe(true);
    const road = await nodes();
    for (const name of [BIKE_NODE.pedalL, BIKE_NODE.pedalR]) expect(all.get(name)!.getTranslation()).toEqual(road.get(name)!.getTranslation());
  });
});

describe('bike-classic.glb', () => {
  it('les roues sont des maillages, et le vélo porte les appuis et les pédales de la route', async () => {
    const all = await nodes('bike-classic');
    for (const name of [BIKE_NODE.frontWheel, BIKE_NODE.rearWheel]) expect(all.get(name)!.getMesh(), name).toBeTruthy();
    const road = await nodes();
    for (const name of [BIKE_NODE.crankset, BIKE_NODE.pedalL, BIKE_NODE.pedalR, BIKE_NODE.saddle, BIKE_NODE.hoodL, BIKE_NODE.hoodR]) {
      expect(all.has(name), name).toBe(true);
    }
    for (const name of [BIKE_NODE.pedalL, BIKE_NODE.pedalR, BIKE_NODE.saddle, BIKE_NODE.hoodL, BIKE_NODE.hoodR]) {
      expect(all.get(name)!.getTranslation(), name).toEqual(road.get(name)!.getTranslation());
    }
  });
});

describe('wheels-deep.glb', () => {
  it('deux roues maillées, chacune à la place de celle du vélo de route', async () => {
    const all = await nodes('wheels-deep');
    const road = await nodes();
    for (const name of [BIKE_NODE.frontWheel, BIKE_NODE.rearWheel]) {
      expect(all.get(name)!.getMesh(), name).toBeTruthy();
      all.get(name)!.getTranslation().forEach((v, i) => expect(v, name).toBeCloseTo(road.get(name)!.getTranslation()[i]!, 3));
    }
  });
});
