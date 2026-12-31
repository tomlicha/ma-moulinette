import * as THREE from 'three/webgpu';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { OthersLayer, type PlacedRider } from './others';
import { BIKE_NODE, REGION } from '../core/asset-contract';
import { RegionMaterial } from '../core/region-material';
import { preloadLogo } from './chest-logo';
import { Rider } from './rider';
import { Runner } from './runner';
import type { RiderAssets } from '../core/assets';
import type { RemoteRiderView } from '../../infra/net/world-client';
import type { Figure } from '../../shared/figure';
import { SKELETON } from './rider-pose';
import { paintsOf } from '../../domain/progress/wardrobe/wardrobe';

// La Classique n'entre au catalogue qu'avec la boutique : d'ici là, sa forme est donnée ici.
vi.mock('../../domain/progress/wardrobe/wardrobe', async (original) => {
  const real = await original<typeof import('../../domain/progress/wardrobe/wardrobe')>();
  return { ...real, paintsOf: (o: Parameters<typeof real.paintsOf>[0]) => ({ ...real.paintsOf(o), ...(o.bike === 'velo-classique' && { bike: 'classic' as const }) }) };
});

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
    expect(layer.state()).toEqual([{ slot: 1, sport: 'bike', prints: false, light: false, wearer: 'C1', jersey: paintsOf({ jersey: 'jersey-corail' }).jersey!.color }]);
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
  const make = (loadBike: (build?: string) => Promise<THREE.Group>) =>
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

  it('La Classique : la route le temps du chargement, puis elle ; hors ligne, la route reste', async () => {
    const asked: string[] = [];
    const classic = { ...remote(1, 'm'), outfit: { bike: 'velo-classique' } };
    const layer = make((build) => (asked.push(build!), Promise.resolve(triBike())));
    layer.place(0.016, [classic], self);
    expect(onTri(layer)).toEqual([false]);
    await settle();
    layer.place(0.016, [classic], self);
    expect(onTri(layer)).toEqual([true]);
    expect(asked).toEqual(['classic']);

    const offline = make(() => Promise.reject(new Error('hors ligne')));
    offline.place(0.016, [classic], self);
    await settle();
    offline.place(0.016, [classic], self);
    expect(onTri(offline)).toEqual([false]);
  });

  describe('compilé avant de paraître', () => {
    const flush = () => new Promise((r) => setTimeout(r));
    /** Des préparations en attente : chacune retient ce qu'on lui a donné à compiler. */
    const slow = () => {
      const waiting: { object: THREE.Object3D; done: () => void }[] = [];
      const prepare = (object: THREE.Object3D) => new Promise<void>((done) => waiting.push({ object, done }));
      return { waiting, prepare };
    };

    it('le vélo de route reste tant que celui de triathlon n’est pas compilé, options comprises ; l’essai reste', async () => {
      const { waiting, prepare } = slow();
      const layer = new OthersLayer(riderAssets('homme'), flat, -1.6, undefined, () => new Promise(() => {}), undefined, prepare, () => Promise.resolve(triBike()));
      const gone = vi.spyOn(Rider.prototype, 'dispose');
      layer.place(0.016, [tri(1)], self);
      await flush();
      layer.place(0.016, [tri(1)], self);
      expect(onTri(layer)).toEqual([false]);
      expect(waiting).toHaveLength(1);
      expect(waiting[0]!.object.getObjectByName(BIKE_NODE.rearDisc)!.visible).toBe(true);
      waiting[0]!.done();
      await flush();
      layer.place(0.016, [tri(1)], self);
      expect(onTri(layer)).toEqual([true]);
      expect(gone).not.toHaveBeenCalled(); // libéré, le moteur oublierait son programme
      layer.dispose();
      expect(gone).toHaveBeenCalledTimes(2);
      gone.mockRestore();
    });

    it('au loin, le porteur reste complet tant que le vélo allégé n’est pas compilé', async () => {
      const { waiting, prepare } = slow();
      const light = async (full: RiderAssets) => {
        const bike = full.bike.clone(true);
        bike.add(Object.assign(new THREE.Object3D(), { name: 'allégé' }));
        return { bike, avatar: full.avatar };
      };
      const layer = new OthersLayer(riderAssets('homme'), flat, -1.6, undefined, light, undefined, prepare, () => Promise.resolve(triBike()));
      const riders = [1, 2, 3, 4].map((slot) => ({ ...tri(slot), point: { ...tri(slot).point, x: 10 * slot } }));
      const farIsLight = () => {
        layer.place(0.016, riders, self);
        return layer.group.children.filter((g) => has(g, 'contre-la-montre') && has(g, 'allégé')).length;
      };
      farIsLight();
      await flush();
      waiting[0]!.done(); // le complet
      await flush();
      farIsLight(); // le complet monté : son allégé se calcule, puis se compile
      await flush();
      expect(farIsLight()).toBe(0);
      expect(waiting).toHaveLength(2);
      waiting[1]!.done();
      await flush();
      expect(farIsLight()).toBe(1);
      layer.dispose();
    });

    it('la couche jetée pendant le chargement ne prépare rien', async () => {
      const { waiting, prepare } = slow();
      const layer = new OthersLayer(riderAssets('homme'), flat, -1.6, undefined, () => new Promise(() => {}), undefined, prepare, () => Promise.resolve(triBike()));
      layer.place(0.016, [tri(1)], self);
      layer.dispose();
      await flush();
      expect(waiting).toHaveLength(0);
    });
  });
});

/** Les mêmes modèles, avec un maillage à squelette sur le buste : de quoi recevoir l'écusson. */
function printable(marker: string): RiderAssets {
  const a = riderAssets(marker);
  const bones = SKELETON.map((b) => a.avatar.getObjectByName(b.bone) as THREE.Bone);
  const chest = SKELETON.findIndex((b) => b.bone === 'chest');
  const g = new THREE.BufferGeometry();
  const set = (name: string, size: number, values: number[]) => g.setAttribute(name, new THREE.Float32BufferAttribute(values, size));
  set('position', 3, [-0.05, 0.05, 0, 0.05, 0.05, 0, 0, 0.12, 0]);
  set('normal', 3, [0, 0, 1, 0, 0, 1, 0, 0, 1]);
  set('_region', 1, [REGION.jersey, REGION.jersey, REGION.jersey]);
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([0, 1, 2].flatMap(() => [chest, 0, 0, 0]), 4));
  set('skinWeight', 4, [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
  g.setIndex([0, 1, 2]);
  const body = new THREE.SkinnedMesh(g);
  body.name = 'corps';
  a.avatar.add(body);
  body.bind(new THREE.Skeleton(bones), new THREE.Matrix4());
  return a;
}

describe('OthersLayer : le dessin d’un porteur qui s’éloigne et revient', () => {
  const self = new THREE.Vector3();
  const outfit = { jersey: 'tenue-vert-blanc' };
  const near = [1, 2, 3].map((i) => rider(i, i * 3));
  const worn = (x: number, more: Partial<RemoteRiderView> = {}): RemoteRiderView => ({ ...rider(9, x), outfit, ...more });
  const close = (l: OthersLayer, more?: Partial<RemoteRiderView>) => l.place(0.016, [...near, worn(1, more), rider(10, 20)], self);
  const far = (l: OthersLayer, more?: Partial<RemoteRiderView>) => l.place(0.016, [...near, worn(30, more), rider(10, 20)], self);
  /** Le groupe du porteur dans la scène : le seul à l'abscisse 1 (près) ou 30 (loin). */
  const groupAt = (l: OthersLayer, x: number) => l.group.children.find((g) => Math.abs(g.position.x - x) < 0.5)!;

  beforeAll(async () => {
    const load = vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockImplementation(async () => new THREE.Texture() as THREE.Texture<HTMLImageElement>);
    await preloadLogo('crest');
    load.mockRestore();
  });

  /** Une couche dont le porteur a été vu de près, puis éloigné au modèle allégé. */
  async function parked() {
    const layer = new OthersLayer(printable('complet'), flat, -1.6, undefined, () => Promise.resolve(printable('léger')));
    close(layer);
    await Promise.resolve();
    close(layer);
    const full = groupAt(layer, 1);
    const dispose = vi.spyOn(Rider.prototype, 'dispose');
    far(layer);
    expect(has(groupAt(layer, 30), 'léger')).toBe(true);
    const light = groupAt(layer, 30);
    /** Les libérations du porteur seul : d'autres coureurs changent aussi de modèle quand il s'écarte. */
    const freed = (group: THREE.Object3D) => dispose.mock.contexts.filter((r) => (r as Rider).group === group).length;
    return { layer, full, light, dispose, freed };
  }

  it('dit si le dessin est réellement à l’écran, et qui est au modèle allégé', async () => {
    let compiled!: () => void;
    const layer = new OthersLayer(printable('complet'), flat, -1.6, undefined, () => Promise.resolve(printable('léger')), undefined, () => new Promise<void>((done) => (compiled = done)));
    const mine = () => {
      const { prints, light } = layer.state().find((s) => s.slot === 9)!;
      return { prints, light };
    };
    close(layer);
    expect(mine()).toEqual({ prints: false, light: false }); // près, mais pas encore compilé
    compiled();
    await new Promise((r) => setTimeout(r));
    close(layer);
    expect(mine()).toEqual({ prints: true, light: false });
    far(layer);
    expect(mine()).toEqual({ prints: false, light: true });
  });

  it('ne garde de côté que les trois derniers modèles habillés : les dessins plus anciens sont libérés', async () => {
    const layer = new OthersLayer(printable('complet'), flat, -1.6, undefined, () => Promise.resolve(printable('léger')));
    /** Neuf porteurs : ceux de `ahead` à 1, 2 et 3 m, les autres au loin, derrière un coureur sans dessin à 20 m. */
    const show = (ahead: number[]) =>
      layer.place(
        0.016,
        [
          rider(10, 20),
          ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((slot) => ({ ...rider(slot, ahead.includes(slot) ? ahead.indexOf(slot) + 1 : 40 + slot), outfit })),
        ],
        self,
      );
    const inFront = () => [1, 2, 3].map((x) => groupAt(layer, x));
    show([1, 2, 3]);
    await Promise.resolve();
    show([1, 2, 3]);
    const first = inFront();
    show([4, 5, 6]);
    const second = inFront();
    const dispose = vi.spyOn(Rider.prototype, 'dispose');
    const freed = (group: THREE.Object3D) => dispose.mock.contexts.filter((r) => (r as Rider).group === group).length;
    show([7, 8, 9]);
    expect(first.map(freed)).toEqual([1, 1, 1]);
    expect(second.map(freed)).toEqual([0, 0, 0]);
    show([4, 5, 6]);
    expect(inFront()).toEqual(second); // les derniers mis de côté reparaissent tels quels
    dispose.mockRestore();
  });

  it('après un changement d’activité seul, le modèle mis de côté n’est pas recomparé à chaque image', async () => {
    const { layer, dispose } = await parked();
    const again = { ...outfit };
    far(layer, { outfit: again, activity: 'workout' });
    const stringify = vi.spyOn(JSON, 'stringify');
    far(layer, { outfit: again, activity: 'workout' });
    expect(stringify.mock.calls.filter((c) => c[0] === again)).toEqual([]);
    stringify.mockRestore();
    dispose.mockRestore();
  });

  it('au modèle allégé, le modèle complet habillé est gardé de côté et reparaît tel quel', async () => {
    const { layer, full, light, dispose, freed } = await parked();
    expect(freed(full)).toBe(0);
    const paint = vi.spyOn(RegionMaterial.prototype, 'paint');
    close(layer);
    expect(groupAt(layer, 1)).toBe(full);
    expect(freed(light)).toBe(1); // le modèle allégé
    expect(freed(full)).toBe(0);
    expect(paint).not.toHaveBeenCalled();
    expect(layer.group.children).toHaveLength(5);
    paint.mockRestore();
    dispose.mockRestore();
  });

  it('l’écusson ne porte pas d’ombre, et le modèle mis de côté revient avec les ombres du moment', async () => {
    const { layer, full, dispose } = await parked();
    const casting = () => {
      const skinned: boolean[] = [];
      full.traverse((o) => void ((o as THREE.SkinnedMesh).isSkinnedMesh && skinned.push(o.castShadow)));
      return skinned.sort();
    };
    expect(casting()).toEqual([false, true]); // le corps, pas son dessin
    layer.setShadows(false);
    close(layer);
    expect(groupAt(layer, 1)).toBe(full);
    expect(casting()).toEqual([false, false]);
    dispose.mockRestore();
  });

  it('il est libéré quand le coureur quitte la scène, ou quand la couche est jetée', async () => {
    const gone = await parked();
    gone.layer.place(0.016, [...near, rider(10, 20)], self);
    expect([gone.freed(gone.light), gone.freed(gone.full)]).toEqual([1, 1]); // l'allégé et le complet gardé
    gone.dispose.mockRestore();
    const thrown = await parked();
    thrown.layer.dispose();
    expect([thrown.freed(thrown.light), thrown.freed(thrown.full)]).toEqual([1, 1]);
    thrown.dispose.mockRestore();
  });

  it('il est libéré quand l’allure change : de retour, le coureur est rhabillé à neuf', async () => {
    const { layer, full, dispose, freed } = await parked();
    const more = { outfit: { jersey: 'jersey-corail' } };
    far(layer, more);
    expect(freed(full)).toBe(1);
    close(layer, more);
    expect(groupAt(layer, 1)).not.toBe(full);
    dispose.mockRestore();
  });

  it('une allure redite à l’identique (seule l’activité change) garde le modèle mis de côté', async () => {
    const { layer, full, dispose, freed } = await parked();
    far(layer, { outfit: { ...outfit }, activity: 'workout' });
    close(layer, { outfit: { ...outfit }, activity: 'idle' });
    expect(freed(full)).toBe(0);
    expect(groupAt(layer, 1)).toBe(full);
    dispose.mockRestore();
  });

  it('sans modèle allégé, le porteur qui s’éloigne cache son dessin sans le refaire', () => {
    const layer = new OthersLayer(printable('complet'), flat, -1.6, undefined, () => new Promise(() => {}));
    close(layer);
    const show = vi.spyOn(Rider.prototype, 'showPrints');
    const paint = vi.spyOn(RegionMaterial.prototype, 'paint');
    far(layer);
    close(layer);
    expect(paint.mock.calls.filter((c) => c[0].wearer === 'C9')).toEqual([]);
    expect(show.mock.calls.map((c) => c[0])).toContain(false);
    show.mockRestore();
    paint.mockRestore();
  });

  it('passe la préparation à ses coureurs : l’écusson d’un nouvel arrivant attend d’être compilé', () => {
    const prepare = vi.fn(() => new Promise<void>(() => {}));
    const layer = new OthersLayer(printable('homme'), flat, -1.6, undefined, undefined, undefined, prepare);
    layer.place(0.016, [{ ...rider(1, 3), outfit }], self);
    expect(prepare).toHaveBeenCalledTimes(1);
  });
});

describe('OthersLayer : un coureur parti pendant que sa combinaison se construit', () => {
  const self = new THREE.Vector3();
  /** Les images à venir, tenues à la main ; `frame` en joue une. */
  const frames: (() => void)[] = [];
  const frame = async () => {
    for (const f of frames.splice(0)) f();
    await new Promise((r) => setTimeout(r));
  };
  let canvases = 0;
  beforeAll(async () => {
    const gradient = { addColorStop: () => {} };
    const ctx: object = new Proxy({} as Record<string | symbol, unknown>, {
      get: (o, key) => {
        if (key in o) return o[key];
        if (key === 'canvas') return { width: 4, height: 4 };
        if (key === 'measureText') return () => ({ width: 10 });
        return () => gradient;
      },
    });
    vi.stubGlobal('document', { createElement: () => (canvases++, { width: 0, height: 0, getContext: () => ctx }) });
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => frames.push(f));
    // Chaque lecture de l'horloge coûte 10 ms : une seule étape par image.
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (now += 10));
    vi.stubGlobal(
      'Image',
      class {
        onload?: () => void;
        set src(_url: string) {
          queueMicrotask(() => this.onload?.());
        }
      },
    );
    await preloadLogo('tri-france');
  });
  afterAll(() => void vi.unstubAllGlobals());

  const dressed = { ...rider(1, 3), outfit: { jersey: 'combinaison-france' } };
  const bodies = (l: OthersLayer) => {
    let n = 0;
    l.group.traverse((o) => void ((o as THREE.SkinnedMesh).isSkinnedMesh && n++));
    return n;
  };

  /** Une couche dont le porteur arrive, sa construction commencée. */
  async function halfBuilt() {
    const layer = new OthersLayer(printable('homme'), flat, -1.6, undefined, undefined, undefined, () => Promise.resolve());
    canvases = 0;
    layer.place(0.016, [dressed], self);
    for (let i = 0; i < 4; i++) await frame();
    expect(canvases).toBeGreaterThan(1);
    expect(canvases).toBeLessThan(5);
    return layer;
  }
  /** Les images suivantes ne dessinent plus rien. */
  const stopped = async () => {
    const drawn = canvases;
    for (let i = 0; i < 5; i++) await frame();
    expect(canvases).toBe(drawn);
  };

  it('retiré : la construction s’arrête là, rien n’est posé', async () => {
    const layer = await halfBuilt();
    const figure = layer.group.children[0]!;
    const before = bodies(layer);
    layer.place(0.016, [], self);
    await stopped();
    expect(before).toBe(2); // le corps et l'écusson caché
    let left = 0;
    figure.traverse((o) => void ((o as THREE.SkinnedMesh).isSkinnedMesh && left++));
    expect(left).toBe(1);
  });

  it('la couche jetée : la construction s’arrête aussi', async () => {
    const layer = await halfBuilt();
    layer.dispose();
    await stopped();
  });
});

describe('OthersLayer : le coureur à pied compilé d’avance', () => {
  const self = new THREE.Vector3();
  const onFoot: RemoteRiderView = { ...rider(1, 3), sport: 'run', speedMs: 3, cadenceRpm: 170 };
  const flush = () => new Promise((r) => setTimeout(r));
  const make = (prepare: (o: THREE.Object3D) => Promise<unknown>) => new OthersLayer(riderAssets('homme'), flat, -1.6, undefined, () => new Promise(() => {}), () => Promise.resolve(runnerModel()), prepare);

  it('il ne paraît qu’une fois compilé, et la matière compilée reste tant que la couche vit', async () => {
    let compiled!: () => void;
    const prepare = vi.fn(() => new Promise<void>((r) => (compiled = r)));
    const l = make(prepare);
    const gone = vi.spyOn(Runner.prototype, 'dispose');
    l.place(0.016, [onFoot], self);
    await flush();
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(l.place(0.016, [onFoot], self)).toEqual([]);
    compiled();
    await flush();
    expect(l.place(0.016, [onFoot], self)).toHaveLength(1);
    l.place(0.016, [], self);
    expect(gone).toHaveBeenCalledTimes(1); // le coureur parti, pas le modèle compilé
    l.dispose();
    expect(gone).toHaveBeenCalledTimes(2);
    gone.mockRestore();
  });

  it('la couche jetée pendant le chargement ne prépare rien', async () => {
    const prepare = vi.fn(() => Promise.resolve());
    const l = make(prepare);
    l.place(0.016, [onFoot], self);
    l.dispose();
    await flush();
    expect(prepare).not.toHaveBeenCalled();
  });
});

describe('OthersLayer : les coureurs à pied lointains', () => {
  const self = new THREE.Vector3();
  const spies: { mockRestore(): void }[] = [];
  /** Les images à venir, tenues à la main : la préparation d'un modèle allégé s'étale sur elles. */
  const frames: (() => void)[] = [];
  beforeAll(() => void vi.stubGlobal('requestAnimationFrame', (f: () => void) => frames.push(f)));
  afterAll(() => void vi.unstubAllGlobals());
  afterEach(() => {
    spies.splice(0).forEach((s) => s.mockRestore());
    frames.length = 0;
  });
  const flush = () => new Promise((r) => setTimeout(r));
  /** Joue les images jusqu'à la fin de tout ce qui attend. */
  const settle = async () => {
    for (let i = 0; i < 100; i++) {
      await flush();
      if (!frames.length) return;
      for (const f of frames.splice(0)) f();
    }
    throw new Error('la préparation ne finit pas');
  };

  const onFoot = (slot: number, x = slot * 3, more: Partial<RemoteRiderView> = {}): RemoteRiderView => ({ ...rider(slot, x), sport: 'run', speedMs: 3, cadenceRpm: 170, ...more });
  const runners = (n: number) => Array.from({ length: n }, (_, i) => onFoot(i + 1));
  const full = (f: Figure) => Promise.resolve(printable(`complet ${f}`).avatar);
  const lighter = (model: THREE.Group) => Promise.resolve(printable(model.getObjectByName('complet f') ? 'léger f' : 'léger m').avatar);
  function setup(lighten: (full: THREE.Group) => Promise<THREE.Group> = lighter, prepare?: (o: THREE.Object3D) => Promise<unknown>) {
    const lightened = vi.fn(lighten);
    const layer = new OthersLayer(riderAssets('homme'), flat, -1.6, undefined, () => new Promise(() => {}), full, prepare, undefined, lightened);
    return { layer, lightened };
  }
  /** Le modèle de chaque coureur dessiné, du plus proche au plus loin. */
  const details = (l: OthersLayer) =>
    [...l.group.children]
      .sort((a, b) => a.position.x - b.position.x)
      .map((g) => (g.getObjectByName('léger m') || g.getObjectByName('léger f') ? 'léger' : 'complet'));
  /** Place, laisse tout se préparer, replace. */
  const shown = async (l: OthersLayer, riders: RemoteRiderView[]) => {
    l.place(0.016, riders, self); // le modèle du coureur se charge
    await settle();
    l.place(0.016, riders, self); // il paraît ; au-delà des plus proches, l'allégé se prépare
    await settle();
    l.place(0.016, riders, self);
  };
  const thigh = (l: OthersLayer, x: number) => l.group.children.find((g) => Math.abs(g.position.x - x) < 0.5)!.getObjectByName('thigh_l')!.quaternion.clone();

  beforeAll(async () => {
    const load = vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockImplementation(async () => new THREE.Texture() as THREE.Texture<HTMLImageElement>);
    await preloadLogo('crest');
    load.mockRestore();
  });

  it('au-delà des trois plus proches, il prend le modèle allégé, comme un cycliste', async () => {
    const { layer, lightened } = setup();
    await shown(layer, runners(16));
    expect(details(layer)).toEqual([...Array(3).fill('complet'), ...Array(13).fill('léger')]);
    expect(lightened).toHaveBeenCalledTimes(1); // un seul calcul pour tous
    expect(layer.state().map((s) => s.sport)).toEqual(Array(16).fill('run'));
    // Le dernier passe devant : il redevient complet, et celui qu'il repousse au 4e rang le reste.
    layer.place(0.016, [...runners(15), onFoot(16, 1)], self);
    expect(details(layer).slice(0, 5)).toEqual(['complet', 'complet', 'complet', 'complet', 'léger']);
  });

  it('il n’est calculé que s’il y a un coureur au-delà des plus proches', async () => {
    const { layer, lightened } = setup();
    await shown(layer, runners(3));
    expect(lightened).not.toHaveBeenCalled();
    await shown(layer, runners(4));
    expect(lightened).toHaveBeenCalledTimes(1);
  });

  it('ses poses se calculent au fil des images et il se compile avant de paraître ; d’ici là, le corps complet reste', async () => {
    let compiled: (() => void) | undefined;
    const prepare = vi.fn((o: THREE.Object3D) => (o.getObjectByName('léger m') ? new Promise<void>((r) => (compiled = r)) : Promise.resolve()));
    const { layer } = setup(lighter, prepare);
    layer.place(0.016, runners(5), self);
    await settle();
    layer.place(0.016, runners(5), self);
    await flush(); // le modèle allégé est calculé, pas ses poses
    expect(frames.length).toBeGreaterThan(0);
    expect(compiled).toBeUndefined();
    layer.place(0.016, runners(5), self);
    expect(details(layer)).toEqual(Array(5).fill('complet'));
    await settle();
    layer.place(0.016, runners(5), self);
    expect(details(layer)).toEqual(Array(5).fill('complet')); // pas encore compilé
    compiled!();
    await settle();
    layer.place(0.016, runners(5), self);
    expect(details(layer)).toEqual(['complet', 'complet', 'complet', 'léger', 'léger']);
  });

  it('en échec : ils restent complets, c’est dit, et le calcul n’est pas relancé à chaque image', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    spies.push(warn);
    const { layer, lightened } = setup(() => Promise.reject(new Error('trop gros')));
    await shown(layer, runners(5));
    for (let i = 0; i < 3; i++) layer.place(0.016, runners(5), self);
    await settle();
    expect(details(layer)).toEqual(Array(5).fill('complet'));
    expect(lightened).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('sa foulée continue d’un modèle à l’autre', async () => {
    const steady = setup(() => new Promise(() => {}));
    const swapping = setup();
    const riders = runners(5);
    for (const { layer } of [steady, swapping]) {
      layer.place(0.016, riders, self);
      await settle();
      for (let i = 0; i < 20; i++) layer.place(0.05, riders, self);
      await settle(); // l'allégé de l'un est prêt
      layer.place(0.05, riders, self);
    }
    expect(details(swapping.layer)[4]).toBe('léger');
    expect(thigh(swapping.layer, 15).angleTo(thigh(steady.layer, 15))).toBeLessThan(1e-3);
  });

  it('chaque personnage a le sien ; en changeant, il reste complet le temps de le préparer', async () => {
    const { layer, lightened } = setup();
    await shown(layer, runners(4));
    const changed = [...runners(3), onFoot(4, 12, { figure: 'f' })];
    layer.place(0.016, changed, self); // le complet de l'autre se charge
    await settle();
    layer.place(0.016, changed, self);
    await settle();
    layer.place(0.016, changed, self);
    const far = layer.group.children.find((g) => g.position.x > 11)!;
    expect(has(far, 'léger f')).toBe(true);
    expect(has(far, 'léger m')).toBe(false);
    expect(lightened).toHaveBeenCalledTimes(2);
  });

  it('il est libéré en partant ou avec la couche ; le complet habillé est gardé de côté et reparaît', async () => {
    const gone = vi.spyOn(Runner.prototype, 'dispose');
    spies.push(gone);
    const { layer } = setup();
    const outfit = { jersey: 'tenue-vert-blanc' };
    const near = runners(3);
    const worn = (x: number) => onFoot(9, x, { outfit });
    await shown(layer, [...near, worn(1), onFoot(10, 20)]);
    const dressed = layer.group.children.find((g) => Math.abs(g.position.x - 1) < 0.5)!;
    gone.mockClear();
    layer.place(0.016, [...near, worn(30), onFoot(10, 20)], self);
    expect(details(layer).at(-1)).toBe('léger');
    expect(gone.mock.contexts).not.toContain(dressed);
    layer.place(0.016, [...near, worn(1), onFoot(10, 20)], self);
    expect(layer.group.children).toContain(dressed);
    expect(gone).toHaveBeenCalledTimes(2); // son allégé, et le complet de celui qu'il repousse au loin
    layer.place(0.016, [...near, worn(30), onFoot(10, 20)], self);
    gone.mockClear();
    layer.place(0.016, near, self);
    expect(gone).toHaveBeenCalledTimes(3); // l'allégé, le complet gardé, et l'autre
    gone.mockClear();
    layer.dispose();
    expect(gone).toHaveBeenCalledTimes(3);
  });

  it('sans ombres sur un appareil à la peine, les allégés n’en ont pas non plus', async () => {
    const { layer } = setup();
    layer.setShadows(false);
    await shown(layer, runners(5));
    let casting = 0;
    layer.group.traverse((o) => void ((o as THREE.Mesh).isMesh && o.castShadow && casting++));
    expect(casting).toBe(0);
  });

  it('la couche jetée pendant le calcul ne prépare rien', async () => {
    const prepare = vi.fn(() => Promise.resolve());
    let done!: (g: THREE.Group) => void;
    const { layer } = setup(() => new Promise((r) => (done = r)), prepare);
    layer.place(0.016, runners(5), self);
    await settle();
    layer.place(0.016, runners(5), self);
    layer.dispose();
    prepare.mockClear();
    done(printable('léger m').avatar);
    await flush();
    expect(frames).toHaveLength(0);
    expect(prepare).not.toHaveBeenCalled();
  });
});
