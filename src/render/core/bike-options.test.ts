import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { BIKE_NODE } from './asset-contract';
import { bikeShown, showBikeOptions, unveilBikeOptions } from './bike-options';

const bike = () => {
  const root = new THREE.Group();
  for (const name of [BIKE_NODE.frontSpokes, BIKE_NODE.frontBatons, BIKE_NODE.rearSpokes, BIKE_NODE.rearDisc, BIKE_NODE.frontBottle, BIKE_NODE.rearBottle]) {
    const node = new THREE.Object3D();
    node.name = name;
    root.add(node);
  }
  return root;
};
const shown = (root: THREE.Object3D) => root.children.filter((c) => c.visible).map((c) => c.name);

describe('les options du vélo de triathlon', () => {
  it('sans rien de choisi : des rayons devant et derrière, ni bâtons, ni roue pleine, ni bidon', () => {
    const b = bike();
    showBikeOptions(b, {});
    expect(shown(b)).toEqual([BIKE_NODE.frontSpokes, BIKE_NODE.rearSpokes]);
  });

  it('chaque option se montre seule, les roues à bâtons et pleine remplaçant les rayons', () => {
    const b = bike();
    showBikeOptions(b, { disc: true });
    expect(shown(b)).toEqual([BIKE_NODE.frontSpokes, BIKE_NODE.rearDisc]);
    showBikeOptions(b, { batons: true });
    expect(shown(b)).toEqual([BIKE_NODE.frontBatons, BIKE_NODE.rearSpokes]);
    showBikeOptions(b, { frontBottle: true });
    expect(shown(b)).toEqual([BIKE_NODE.frontSpokes, BIKE_NODE.rearSpokes, BIKE_NODE.frontBottle]);
    showBikeOptions(b, { rearBottle: true });
    expect(shown(b)).toEqual([BIKE_NODE.frontSpokes, BIKE_NODE.rearSpokes, BIKE_NODE.rearBottle]);
  });

  it('un vélo sans ces nœuds (le vélo de route) n’en souffre pas', () => {
    expect(() => showBikeOptions(new THREE.Group(), { disc: true })).not.toThrow();
  });
});

describe('ce qu’on voit d’un vélo dessiné', () => {
  /** Un vélo monté : son pédalier, ses options, et pour le triathlon les appuis des prolongateurs. */
  const mounted = (tri: boolean) => {
    const root = tri ? bike() : new THREE.Group();
    root.add(Object.assign(new THREE.Object3D(), { name: BIKE_NODE.crankset }));
    if (tri) root.add(Object.assign(new THREE.Object3D(), { name: BIKE_NODE.padL }));
    return new THREE.Group().add(root);
  };

  it('dit le modèle et les options montrées', () => {
    const tri = mounted(true);
    showBikeOptions(tri, { disc: true, frontBottle: true });
    expect(bikeShown(tri)).toEqual({ bike: 'tri', options: [BIKE_NODE.rearDisc, BIKE_NODE.frontBottle] });
    expect(bikeShown(mounted(false))).toEqual({ bike: 'road', options: [] });
  });

  it('sans vélo (un coureur à pied), rien', () => {
    expect(bikeShown(new THREE.Group())).toBeUndefined();
  });

  it('dévoile toutes les options, le temps de compiler leurs programmes', () => {
    const b = bike();
    showBikeOptions(b, {});
    unveilBikeOptions(b);
    expect(shown(b)).toHaveLength(6);
  });
});
