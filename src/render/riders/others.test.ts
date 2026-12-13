import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { OthersLayer, type PlacedRider } from './others';
import { BIKE_NODE } from '../core/asset-contract';
import type { RiderAssets } from '../core/assets';
import type { RemoteRiderView } from '../../infra/net/world-client';
import { SKELETON } from './rider-pose';

// `tags` ne lit ni les modèles ni le relief : des coquilles suffisent.
const layer = new OthersLayer({} as never, {} as never, -1.6);

/** Caméra en (0, 2, 0) regardant vers +x, comme la vue de poursuite. */
function camera() {
  const cam = new THREE.PerspectiveCamera(58, 16 / 9, 0.3, 4000);
  cam.position.set(0, 2, 0);
  cam.lookAt(10, 2, 0);
  cam.updateMatrixWorld();
  return cam;
}

const at = (slot: number, x: number, z = 0, distanceM = Math.abs(x)): PlacedRider => ({ slot, name: `C${slot}`, x, y: 0, z, distanceM });

describe('OthersLayer.tags', () => {
  it('place le nom d’un coureur devant la caméra, au centre de l’écran', () => {
    const tags = layer.tags([at(1, 20)], camera(), 1000, 500);
    expect(tags).toHaveLength(1);
    expect(tags[0]!.x).toBeCloseTo(500, 0);
    expect(tags[0]!.y).toBeGreaterThan(0);
    expect(tags[0]!.y).toBeLessThan(500);
  });

  it('ne montre pas un coureur derrière la caméra, de près comme de loin', () => {
    const cam = camera();
    expect(layer.tags([at(1, -0.6), at(2, -5), at(3, -40)], cam, 1000, 500)).toEqual([]);
  });

  it('ne montre pas un coureur hors du champ latéral', () => {
    expect(layer.tags([at(1, 5, 30)], camera(), 1000, 500)).toEqual([]);
  });

  it('ne montre pas les coureurs trop lointains', () => {
    expect(layer.tags([at(1, 200, 0, 200)], camera(), 1000, 500)).toEqual([]);
  });
});

/** Un vélo et un avatar réduits à leurs nœuds ; `detail` les distingue (complet ou allégé). */
function riderAssets(detail: string): RiderAssets {
  const bike = new THREE.Group();
  for (const name of Object.values(BIKE_NODE)) {
    const o = new THREE.Object3D();
    o.name = name;
    o.position.set(0, name === BIKE_NODE.frontWheel ? 0.34 : 0.9, name.includes('hood') ? 0.6 : 0);
    bike.add(o);
  }
  const avatar = new THREE.Group();
  avatar.name = detail;
  for (const b of SKELETON) {
    const o = new THREE.Object3D();
    o.name = b.bone;
    avatar.add(o);
  }
  return { bike, avatar };
}

const rider = (slot: number, x: number): RemoteRiderView =>
  ({ slot, name: `C${slot}`, point: { x, y: 0, z: 0, heading: 0, edgeId: 'e' }, gradePct: 0, speedMs: 5, cadenceRpm: 80, powerW: 200, riding: true, d: 0 }) as unknown as RemoteRiderView;

describe('OthersLayer : le détail selon la distance', () => {
  const layout = { surfaceAt: () => ({ lift: 0, bank: 0 }), roadY: () => 0 } as never;
  /** Le détail de chaque coureur dessiné, du plus proche au plus loin. */
  const details = (l: OthersLayer) =>
    l.group.children
      .map((g) => ({ x: g.position.x, detail: g.getObjectByName('complet') ? 'complet' : 'léger' }))
      .sort((a, b) => a.x - b.x)
      .map((r) => r.detail);

  it('garde complets les trois plus proches, allège les autres, et suit les changements de place', async () => {
    const light = riderAssets('léger');
    const l = new OthersLayer(riderAssets('complet'), layout, -1.6, () => Promise.resolve(light));
    const self = new THREE.Vector3();
    const riders = [1, 2, 3, 4, 5, 6].map((i) => rider(i, i * 3));
    l.place(0.016, riders, self); // la première rencontre lance le calcul du modèle allégé
    await Promise.resolve();
    l.place(0.016, riders, self);
    expect(details(l)).toEqual(['complet', 'complet', 'complet', 'léger', 'léger', 'léger']);
    // Le dernier passe devant tout le monde : il devient complet, et celui qu'il repousse au 4e rang le reste.
    l.place(0.016, [...riders.slice(0, 5), rider(6, 1)], self);
    expect(details(l)).toEqual(['complet', 'complet', 'complet', 'complet', 'léger', 'léger']);
    expect(l.count).toBe(6);
  });
});
