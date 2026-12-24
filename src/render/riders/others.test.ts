import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { OthersLayer, type PlacedRider } from './others';
import { BIKE_NODE } from '../core/asset-contract';
import type { RiderAssets } from '../core/assets';
import type { RemoteRiderView } from '../../infra/net/world-client';
import type { Figure } from '../../shared/figure';
import { SKELETON } from './rider-pose';
import { paintsOf } from '../../domain/progress/wardrobe/wardrobe';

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
  // Le vélo de route : sans les appuis des prolongateurs.
  const at: Partial<Record<keyof typeof BIKE_NODE, [number, number, number]>> = {
    frontWheel: [0, 0.34, 0.6],
    rearWheel: [0, 0.34, -0.4],
    crankset: [0, 0.27, 0],
    pedalL: [0.1, 0.1, 0],
    pedalR: [-0.1, 0.44, 0],
    saddle: [0, 0.9666, -0.266],
    hoodL: [0.205, 0.892, 0.588],
    hoodR: [-0.205, 0.892, 0.588],
  };
  for (const [key, position] of Object.entries(at)) {
    const o = new THREE.Object3D();
    o.name = BIKE_NODE[key as keyof typeof BIKE_NODE];
    o.position.set(...position);
    bike.add(o);
  }
  const avatar = new THREE.Group();
  for (const b of SKELETON) avatar.add(Object.assign(new THREE.Object3D(), { name: b.bone }));
  avatar.add(Object.assign(new THREE.Object3D(), { name: marker }));
  return { bike, avatar };
}

const flat = { surfaceAt: (_x: number, _z: number, s: unknown) => s, roadY: (_e: string, y: number) => y } as never;
const remote = (slot: number, figure: Figure): RemoteRiderView => ({
  slot, name: `C${slot}`, d: 0, point: { x: 10, y: 0, z: 0, heading: 0, edgeId: 'e' }, gradePct: 0, speedMs: 5, cadenceRpm: 80, powerW: 150, riding: true, figure, sport: 'bike', outfit: {}, activity: 'free',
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

describe('OthersLayer : en changeant de ligne', () => {
  it('oriente et penche celui qui déboîte, et lui seul', () => {
    const layer = new OthersLayer(riderAssets('homme'), flat, -1.6);
    const self = new THREE.Vector3(0, 0, 0);
    layer.place(0.016, [remote(1, 'm'), remote(2, 'm')], self, undefined, undefined, (slot) => (slot === 1 ? 1.1 : 0));
    const front = (i: number) => new THREE.Vector3(0, 0, 1).applyQuaternion(layer.group.children[i]!.quaternion);
    expect(front(0).z).toBeLessThan(-0.1); // cap vers +x : la gauche est −z
    expect(front(1).z).toBeCloseTo(0);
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

describe('OthersLayer.setShadows', () => {
  /** Modèle avec un maillage sur le vélo et un autre, sans ombre, comme le vélo allégé. */
  function meshedAssets(): RiderAssets {
    const assets = riderAssets('m');
    assets.bike.add(Object.assign(new THREE.Mesh(), { name: 'cadre' }));
    const spokes = Object.assign(new THREE.Mesh(), { name: 'rayons' });
    spokes.userData.noShadow = true;
    assets.bike.add(spokes);
    assets.avatar.add(Object.assign(new THREE.Mesh(), { name: 'corps' }));
    return assets;
  }
  const casting = (others: OthersLayer) => {
    const names: string[] = [];
    others.group.traverse((o) => (o as THREE.Mesh).isMesh && o.castShadow && names.push(o.name));
    return names.sort();
  };
  const make = () => new OthersLayer(meshedAssets(), flat, -1.6, undefined, () => Promise.reject(new Error('pas de modèle allégé')));

  it('retire l’ombre des coureurs déjà là, et la rend sans la donner à ce qui n’en a pas', () => {
    const others = make();
    others.place(0.1, [remote(1, 'm')], new THREE.Vector3());
    expect(casting(others)).toEqual(['cadre', 'corps']);
    others.setShadows(false);
    expect(casting(others)).toEqual([]);
    others.setShadows(true);
    expect(casting(others)).toEqual(['cadre', 'corps']);
  });

  it('ne donne pas d’ombre aux coureurs arrivés ensuite', () => {
    const others = make();
    others.setShadows(false);
    others.place(0.1, [remote(1, 'm'), remote(2, 'm')], new THREE.Vector3());
    expect(others.count).toBe(2);
    expect(casting(others)).toEqual([]);
  });
});

/** Le personnage à pied réduit à ses os. */
function runnerModel(): THREE.Group {
  const avatar = new THREE.Group();
  for (const b of SKELETON) avatar.add(Object.assign(new THREE.Object3D(), { name: b.bone }));
  avatar.add(Object.assign(new THREE.Object3D(), { name: 'à pied' }));
  return avatar;
}

describe('OthersLayer : à pied, à vélo, garé', () => {
  const self = new THREE.Vector3();
  const onFoot = (slot: number): RemoteRiderView => ({ ...remote(slot, 'm'), sport: 'run', activity: 'run', speedMs: 3, cadenceRpm: 170 });
  const settle = async () => {
    for (let i = 0; i < 4; i++) await Promise.resolve();
  };
  const make = (loadRunner: (f: Figure) => Promise<THREE.Group>, prepare?: (o: THREE.Object3D) => Promise<unknown>) =>
    new OthersLayer(riderAssets('homme'), flat, -1.6, undefined, () => Promise.reject(new Error('complet seulement')), loadRunner, prepare);
  const bike = (l: OthersLayer) => l.group.children.map((g) => has(g, BIKE_NODE.crankset));

  it('dessine un coureur à pied sans vélo, une fois son modèle chargé et préparé', async () => {
    let prepared = 0;
    const layer = make(() => Promise.resolve(runnerModel()), () => Promise.resolve(prepared++));
    expect(layer.place(0.016, [onFoot(1)], self)).toEqual([]); // il attend son modèle plutôt que de paraître à vélo
    await settle();
    expect(layer.place(0.016, [onFoot(1)], self)).toHaveLength(1);
    expect(prepared).toBe(1);
    expect(bike(layer)).toEqual([false]);
  });

  it('passe du vélo à la course et retour avec un seul corps', async () => {
    const layer = make(() => Promise.resolve(runnerModel()));
    layer.place(0.016, [remote(1, 'm')], self);
    layer.place(0.016, [onFoot(1)], self); // le modèle se charge : il reste à vélo
    expect(bike(layer)).toEqual([true]);
    await settle();
    layer.place(0.016, [onFoot(1)], self);
    expect(bike(layer)).toEqual([false]);
    layer.place(0.016, [remote(1, 'm')], self);
    expect(bike(layer)).toEqual([true]);
  });

  it('sans le modèle à pied, le dessine à vélo et ne le redemande pas', async () => {
    let asked = 0;
    const layer = make(() => (asked++, Promise.reject(new Error('hors ligne'))));
    layer.place(0.016, [onFoot(1)], self);
    await settle();
    layer.place(0.016, [onFoot(1)], self);
    layer.place(0.016, [onFoot(1)], self);
    expect(bike(layer)).toEqual([true]);
    expect(asked).toBe(1);
  });

  it('ne demande le modèle à pied que s’il y a un coureur à pied', () => {
    let asked = 0;
    make(() => (asked++, Promise.resolve(runnerModel()))).place(0.016, [remote(1, 'm')], self);
    expect(asked).toBe(0);
  });

  it('porte sa couleur et son nom, et se repeint quand sa tenue change sans être recréé', () => {
    const layer = make(() => Promise.resolve(runnerModel()));
    layer.place(0.016, [remote(1, 'm')], self);
    const body = layer.group.children[0]!;
    layer.place(0.016, [{ ...remote(1, 'm'), outfit: { jersey: 'jersey-corail' } }], self);
    expect(layer.group.children[0]).toBe(body);
    expect(layer.state()).toEqual([{ slot: 1, sport: 'bike', prints: true, wearer: 'C1', jersey: paintsOf({ jersey: 'jersey-corail' }).jersey!.color }]);
  });

  it('range un coureur garé au bord droit de la route, après tous les autres', () => {
    const layer = make(() => Promise.resolve(runnerModel()));
    const parked = (slot: number): RemoteRiderView => ({ ...remote(slot, 'm'), riding: false, speedMs: 0, activity: 'idle' });
    const placed = layer.place(0.016, [parked(1), remote(2, 'm')], self);
    expect(placed.map((p) => p.slot)).toEqual([2, 1]);
    expect(placed[1]!.z).toBeGreaterThan(placed[0]!.z + 1); // cap vers +x : la droite est +z
    const many = Array.from({ length: 16 }, (_, i) => remote(i + 3, 'm'));
    expect(layer.place(0.016, [parked(1), ...many], self).map((p) => p.slot)).not.toContain(1);
  });

  it('dit son activité sous son nom', () => {
    const layer = make(() => Promise.resolve(runnerModel()));
    const tags = layer.tags([{ ...at(1, 20), activity: 'workout' }], camera(), 1000, 500);
    expect(tags[0]!.doing).toBe('En séance');
  });
});

describe('OthersLayer : le vélo choisi', () => {
  const self = new THREE.Vector3();
  const settle = async () => {
    for (let i = 0; i < 4; i++) await Promise.resolve();
  };
  const triBike = () => {
    const { bike } = riderAssets('vélo');
    bike.add(Object.assign(new THREE.Object3D(), { name: 'contre-la-montre' }), Object.assign(new THREE.Object3D(), { name: BIKE_NODE.rearDisc }));
    return bike;
  };
  const tri = (slot: number, outfit: Record<string, string> = {}): RemoteRiderView => ({ ...remote(slot, 'm'), outfit: { bike: 'velo-triathlon', ...outfit } });
  const make = (loadBike: () => Promise<THREE.Group>) =>
    new OthersLayer(riderAssets('homme'), flat, -1.6, undefined, () => Promise.reject(new Error('complet seulement')), undefined, undefined, loadBike);
  const onTri = (l: OthersLayer) => l.group.children.map((g) => has(g, 'contre-la-montre'));

  it('monte son vélo de triathlon et ses options une fois chargé, sans recréer le coureur', async () => {
    const layer = make(() => Promise.resolve(triBike()));
    layer.place(0.016, [tri(1, { wheel: 'roue-pleine' })], self);
    expect(onTri(layer)).toEqual([false]); // en attendant, le vélo de route
    const body = layer.group.children[0]!;
    await settle();
    layer.place(0.016, [tri(1, { wheel: 'roue-pleine' })], self);
    expect(onTri(layer)).toEqual([true]);
    expect(layer.group.children[0]).toBe(body);
    expect(body.getObjectByName(BIKE_NODE.rearDisc)!.visible).toBe(true);
    layer.place(0.016, [tri(1)], self);
    expect(body.getObjectByName(BIKE_NODE.rearDisc)!.visible).toBe(false);
    layer.place(0.016, [remote(1, 'm')], self);
    expect(onTri(layer)).toEqual([false]);
  });

  it('ne charge ce vélo que si quelqu’un le porte, et une seule fois même s’il manque', async () => {
    let asked = 0;
    const layer = make(() => (asked++, Promise.reject(new Error('hors ligne'))));
    layer.place(0.016, [remote(1, 'm')], self);
    expect(asked).toBe(0);
    layer.place(0.016, [tri(1)], self);
    await settle();
    layer.place(0.016, [tri(1)], self);
    expect(asked).toBe(1);
    expect(onTri(layer)).toEqual([false]);
  });
});
