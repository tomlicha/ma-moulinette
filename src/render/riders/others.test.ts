import * as THREE from 'three/webgpu';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OthersLayer, type PlacedRider } from './others';
import { BIKE_NODE } from '../core/asset-contract';
import type { RiderAssets } from '../core/assets';
import type { RemoteRiderView } from '../../infra/net/world-client';
import type { Figure } from '../../shared/figure';
import { SKELETON } from './rider-pose';
import { Rider } from './rider';
import { RegionMaterial } from '../core/region-material';
import { kitFor } from './jersey';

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

  it('le nom du meneur ne cède jamais sa place, même loin et masqué', () => {
    const tags = layer.tags([at(1, 20), at(2, 160, 0, 160)], camera(), 1000, 500, { slot: 2, topY: 2 });
    expect(tags[0]).toMatchObject({ slot: 2, leader: true });
    expect(tags).toHaveLength(1);
  });

  it('ne montre pas les coureurs trop lointains', () => {
    expect(layer.tags([at(1, 200, 0, 200)], camera(), 1000, 500)).toEqual([]);
  });
});

/** Un vélo et un avatar réduits à leurs nœuds ; `marker` distingue un modèle de l'autre. */
function riderAssets(marker: string): RiderAssets {
  const bike = new THREE.Group();
  const at: Record<keyof typeof BIKE_NODE, [number, number, number]> = {
    frontWheel: [0, 0.34, 0.6],
    rearWheel: [0, 0.34, -0.4],
    crankset: [0, 0.27, 0],
    pedalL: [0.1, 0.1, 0],
    pedalR: [-0.1, 0.44, 0],
    saddle: [0, 0.9666, -0.266],
    hoodL: [0.205, 0.892, 0.588],
    hoodR: [-0.205, 0.892, 0.588],
  };
  for (const [key, name] of Object.entries(BIKE_NODE)) {
    const o = new THREE.Object3D();
    o.name = name;
    o.position.set(...at[key as keyof typeof BIKE_NODE]);
    bike.add(o);
  }
  const avatar = new THREE.Group();
  for (const b of SKELETON) avatar.add(Object.assign(new THREE.Object3D(), { name: b.bone }));
  avatar.add(Object.assign(new THREE.Object3D(), { name: marker }));
  return { bike, avatar };
}

const flat = { surfaceAt: (_x: number, _z: number, s: unknown) => s, roadY: (_e: string, y: number) => y } as never;
const remote = (slot: number, figure: Figure): RemoteRiderView => ({
  slot, name: `C${slot}`, d: 0, point: { x: 10, y: 0, z: 0, heading: 0, edgeId: 'e' }, gradePct: 0, speedMs: 5, cadenceRpm: 80, powerW: 150, riding: true, figure, sport: 'bike', outfit: {},
});
const has = (root: THREE.Object3D, name: string) => !!root.getObjectByName(name);

describe('OthersLayer : personnage des autres', () => {
  it('ne dessine une coureuse qu’une fois son modèle chargé, puis avec lui', async () => {
    let resolve!: (a: RiderAssets) => void;
    const asked: Figure[] = [];
    const layer = new OthersLayer(riderAssets('homme'), flat, -1.6, (f) => {
      asked.push(f);
      return new Promise((r) => (resolve = r));
    });
    const self = new THREE.Vector3(0, 0, 0);
    expect(layer.place(0.016, [remote(1, 'f'), remote(2, 'm')], self).map((p) => p.slot)).toEqual([2]);
    layer.place(0.016, [remote(1, 'f'), remote(2, 'm')], self);
    expect(asked).toEqual(['f']); // demandé une fois
    resolve(riderAssets('femme'));
    await Promise.resolve();
    expect(layer.place(0.016, [remote(1, 'f'), remote(2, 'm')], self).map((p) => p.slot)).toEqual([1, 2]);
    expect(layer.count).toBe(2);
    const groups = layer.group.children;
    expect(groups.filter((g) => has(g, 'femme'))).toHaveLength(1);
    expect(groups.filter((g) => has(g, 'homme'))).toHaveLength(1);
  });

  it('un coureur qui change de personnage change de modèle sur place', async () => {
    const layer = new OthersLayer(riderAssets('homme'), flat, -1.6, () => Promise.resolve(riderAssets('femme')));
    const self = new THREE.Vector3(0, 0, 0);
    layer.place(0.016, [remote(1, 'm')], self);
    const group = layer.group.children[0]!;
    layer.place(0.016, [remote(1, 'f')], self); // le modèle se charge : il reste comme il était
    expect(has(group, 'homme')).toBe(true);
    await Promise.resolve();
    layer.place(0.016, [remote(1, 'f')], self);
    expect(layer.group.children[0]).toBe(group);
    expect(has(group, 'femme')).toBe(true);
    expect(has(group, 'homme')).toBe(false);
  });

  it('montre le modèle d’origine si celui de la coureuse ne se charge pas', async () => {
    const layer = new OthersLayer(riderAssets('homme'), flat, -1.6, () => Promise.reject(new Error('hors ligne')));
    const self = new THREE.Vector3(0, 0, 0);
    layer.place(0.016, [remote(1, 'f')], self);
    await Promise.resolve();
    await Promise.resolve();
    expect(layer.place(0.016, [remote(1, 'f')], self)).toHaveLength(1);
    expect(has(layer.group.children[0]!, 'homme')).toBe(true);
  });
});

const rider = (slot: number, x: number, figure: Figure = 'm'): RemoteRiderView => ({ ...remote(slot, figure), point: { x, y: 0, z: 0, heading: 0, edgeId: 'e' } });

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
    const l = new OthersLayer(riderAssets('complet'), layout, -1.6, undefined, () => Promise.resolve(light));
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

  it('allège chaque personnage avec son propre modèle', async () => {
    const lighter = (full: RiderAssets) => {
      const kind = full.avatar.getObjectByName('femme') ? 'femme' : 'homme';
      return Promise.resolve(riderAssets(`${kind} léger`));
    };
    const l = new OthersLayer(riderAssets('homme'), layout, -1.6, () => Promise.resolve(riderAssets('femme')), lighter);
    const self = new THREE.Vector3();
    const riders = [rider(1, 3), rider(2, 6), rider(3, 9), rider(4, 20, 'f'), rider(5, 25)];
    l.place(0.016, riders, self); // la coureuse attend son modèle
    await Promise.resolve();
    l.place(0.016, riders, self); // elle paraît, complète : son modèle allégé se calcule
    await Promise.resolve();
    l.place(0.016, riders, self);
    const far = l.group.children.filter((g) => g.position.x > 15);
    expect(far.filter((g) => has(g, 'femme léger'))).toHaveLength(1);
    expect(far.filter((g) => has(g, 'homme léger'))).toHaveLength(1);
  });
});

describe('OthersLayer : le meneur', () => {
  it('est dessiné même hors des plus proches, et l’on sait où est sa tête', () => {
    const layer = new OthersLayer(riderAssets('homme'), flat, -1.6);
    const self = new THREE.Vector3();
    const riders = Array.from({ length: 17 }, (_, i) => rider(i + 1, (i + 1) * 3));
    expect(layer.place(0.016, riders, self).map((p) => p.slot)).not.toContain(17);
    const placed = layer.place(0.016, riders, self, undefined, 17);
    expect(placed.map((p) => p.slot)).toContain(17);
    expect(placed).toHaveLength(16);
    expect(layer.headOf(17, new THREE.Vector3())!.x).toBeCloseTo(51);
    expect(layer.headOf(16, new THREE.Vector3())).toBeUndefined(); // lui a cédé sa place
  });
});

describe('OthersLayer : la tenue des autres', () => {
  afterEach(() => void vi.restoreAllMocks());
  const self = new THREE.Vector3();
  const dressed = (slot: number, x: number, outfit: RemoteRiderView['outfit']): RemoteRiderView => ({ ...rider(slot, x), outfit });

  it('repeint un coureur dont l’allure change, sans le recréer, et seulement alors', () => {
    const layer = new OthersLayer(riderAssets('homme'), flat, -1.6);
    const paint = vi.spyOn(RegionMaterial.prototype, 'paint');
    layer.place(0.016, [dressed(1, 3, {})], self);
    const group = layer.group.children[0]!;
    layer.place(0.016, [dressed(1, 3, {})], self);
    expect(paint).not.toHaveBeenCalled(); // habillé dès sa construction, et la même allure ne repeint pas
    layer.place(0.016, [dressed(1, 3, { jersey: 'jersey-corail' })], self);
    layer.place(0.016, [dressed(1, 3, { jersey: 'jersey-corail' })], self);
    expect(paint).toHaveBeenCalledTimes(1);
    expect(paint.mock.calls[0]![0]).toMatchObject({ jersey: { color: 0xff6b5a }, frame: kitFor(1).frame, wearer: 'C1' });
    layer.place(0.016, [{ ...dressed(1, 3, { jersey: 'jersey-corail' }), name: 'Léa' }], self);
    expect(paint.mock.calls[1]![0]).toMatchObject({ wearer: 'Léa' });
    layer.place(0.016, [{ ...dressed(1, 3, { jersey: 'jersey-corail' }), name: 'Léa', sport: 'run' }], self);
    expect(paint.mock.calls[2]![0].frame).toBeUndefined();
    expect(layer.group.children[0]).toBe(group);
  });

  it('n’imprime l’écusson que sur les plus proches', () => {
    const layer = new OthersLayer(riderAssets('homme'), flat, -1.6, undefined, () => new Promise(() => {}));
    const outfit = { jersey: 'tenue-vert-blanc' };
    const others = [1, 2, 3].map((i) => rider(i, i * 3));
    layer.place(0.016, [...others, dressed(9, 30, outfit), rider(10, 40)], self);
    const paint = vi.spyOn(RegionMaterial.prototype, 'paint');
    layer.place(0.016, [...others, dressed(9, 1, outfit), rider(10, 40)], self);
    const mine = () => paint.mock.calls.map((c) => c[0]).filter((k) => k.wearer === 'C9');
    expect(mine()).toHaveLength(1);
    expect(mine()[0]!.logo).toBe('crest');
    layer.place(0.016, [...others, dressed(9, 30, outfit), rider(10, 40)], self);
    expect(mine()).toHaveLength(1); // 4e rang : il reste parmi les proches
    layer.place(0.016, [...others, dressed(9, 30, outfit), rider(10, 20)], self);
    expect(mine()).toHaveLength(2);
    expect(mine()[1]!.logo).toBeUndefined();
  });

  it('retirer un coureur, ou jeter la couche, appelle Rider.dispose', () => {
    const dispose = vi.spyOn(Rider.prototype, 'dispose');
    const layer = new OthersLayer(riderAssets('homme'), flat, -1.6);
    layer.place(0.016, [rider(1, 3), rider(2, 6)], self);
    layer.place(0.016, [rider(1, 3)], self);
    expect(dispose).toHaveBeenCalledTimes(1);
    layer.dispose();
    expect(dispose).toHaveBeenCalledTimes(2);
  });

  it('un coureur qui passe au modèle allégé jette l’ancien', async () => {
    const dispose = vi.spyOn(Rider.prototype, 'dispose');
    const layer = new OthersLayer(riderAssets('complet'), flat, -1.6, undefined, () => Promise.resolve(riderAssets('léger')));
    const riders = [1, 2, 3, 4, 5].map((i) => rider(i, i * 3));
    layer.place(0.016, riders, self);
    await Promise.resolve();
    layer.place(0.016, riders, self);
    expect(dispose).toHaveBeenCalledTimes(2); // les 4e et 5e
  });
});
