import * as THREE from 'three/webgpu';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { OthersLayer, type PlacedRider } from './others';
import { BIKE_NODE, REGION } from '../core/asset-contract';
import type { RiderAssets } from '../core/assets';
import type { RemoteRiderView } from '../../infra/net/world-client';
import type { Figure } from '../../shared/figure';
import { SKELETON } from './rider-pose';
import { Rider } from './rider';
import { Runner } from './runner';
import { RegionMaterial } from '../core/region-material';
import { kitFor } from './jersey';
import { preloadLogo } from './chest-logo';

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

// Sans navigateur, le dessin de l'écusson ne se charge pas : une texture vide le remplace.
beforeAll(() => void vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockImplementation(async () => new THREE.Texture() as THREE.Texture<HTMLImageElement>));
afterAll(() => void vi.restoreAllMocks());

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

describe('OthersLayer : la tenue des autres', () => {
  // Les espions de ces cas seulement : la texture de l'écusson reste en place pour le reste du fichier.
  const spies: { mockRestore(): void }[] = [];
  afterEach(() => spies.splice(0).forEach((s) => s.mockRestore()));
  const spyOn = <T extends object>(o: T, method: keyof T & string) => {
    const spy = vi.spyOn(o, method as never);
    spies.push(spy);
    return spy as unknown as ReturnType<typeof vi.fn>;
  };
  const self = new THREE.Vector3();
  const dressed = (slot: number, x: number, outfit: RemoteRiderView['outfit']): RemoteRiderView => ({ ...rider(slot, x), outfit });

  it('repeint un coureur dont l’allure change, sans le recréer, et seulement alors', () => {
    const layer = new OthersLayer(riderAssets('homme'), flat, -1.6);
    const paint = spyOn(RegionMaterial.prototype, 'paint');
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
    expect(layer.group.children[0]).toBe(group);
  });

  it('n’imprime l’écusson que sur les plus proches', () => {
    const layer = new OthersLayer(riderAssets('homme'), flat, -1.6, undefined, () => new Promise(() => {}));
    const outfit = { jersey: 'tenue-vert-blanc' };
    const others = [1, 2, 3].map((i) => rider(i, i * 3));
    layer.place(0.016, [...others, dressed(9, 30, outfit), rider(10, 40)], self);
    const paint = spyOn(RegionMaterial.prototype, 'paint');
    layer.place(0.016, [...others, dressed(9, 1, outfit), rider(10, 40)], self);
    const mine = () => paint.mock.calls.map((c) => c[0]).filter((k) => k.wearer === 'C9');
    expect(mine()).toHaveLength(1);
    expect(mine()[0]!.logo).toBe('crest');
    layer.place(0.016, [...others, dressed(9, 30, outfit), rider(10, 40)], self);
    expect(mine()).toHaveLength(1); // 4e rang : il reste parmi les proches
    const show = spyOn(Rider.prototype, 'showPrints');
    layer.place(0.016, [...others, dressed(9, 30, outfit), rider(10, 20)], self);
    expect(mine()).toHaveLength(1); // son écusson est caché, pas refait
    expect(show.mock.calls.map((c) => c[0])).toEqual([true, true, true, false, false]);
  });

  it('retirer un coureur, ou jeter la couche, appelle Rider.dispose', () => {
    const dispose = spyOn(Rider.prototype, 'dispose');
    const layer = new OthersLayer(riderAssets('homme'), flat, -1.6);
    layer.place(0.016, [rider(1, 3), rider(2, 6)], self);
    layer.place(0.016, [rider(1, 3)], self);
    expect(dispose).toHaveBeenCalledTimes(1);
    layer.dispose();
    expect(dispose).toHaveBeenCalledTimes(2);
  });

  it('un coureur qui passe au modèle allégé jette l’ancien', async () => {
    const dispose = spyOn(Rider.prototype, 'dispose');
    const layer = new OthersLayer(riderAssets('complet'), flat, -1.6, undefined, () => Promise.resolve(riderAssets('léger')));
    const riders = [1, 2, 3, 4, 5].map((i) => rider(i, i * 3));
    layer.place(0.016, riders, self);
    await Promise.resolve();
    layer.place(0.016, riders, self);
    expect(dispose).toHaveBeenCalledTimes(2); // les 4e et 5e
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

  beforeAll(() => preloadLogo('crest'));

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

  it('passe la préparation à ses coureurs : l’écusson d’un nouvel arrivant attend d’être compilé', () => {
    const prepare = vi.fn(() => new Promise<void>(() => {}));
    const layer = new OthersLayer(printable('homme'), flat, -1.6, undefined, undefined, prepare);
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
    const layer = new OthersLayer(printable('homme'), flat, -1.6, undefined, undefined, () => Promise.resolve());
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

describe('OthersLayer : les coureurs à pied', () => {
  const spies: { mockRestore(): void }[] = [];
  afterEach(() => spies.splice(0).forEach((s) => s.mockRestore()));
  const spyOn = <T extends object>(o: T, method: keyof T & string) => {
    const spy = vi.spyOn(o, method as never);
    spies.push(spy);
    return spy as unknown as ReturnType<typeof vi.fn> & { mock: { contexts: unknown[] } };
  };
  const self = new THREE.Vector3();
  /** Laisse aboutir les chargements et les préparations en attente. */
  const flush = () => new Promise((r) => setTimeout(r));
  const onFoot = (slot: number, x = 3, more: Partial<RemoteRiderView> = {}): RemoteRiderView => ({ ...rider(slot, x), sport: 'run', speedMs: 3, cadenceRpm: 170, ...more });
  const runnerModel = () => Promise.resolve(riderAssets('à pied').avatar);
  const withRunner = (loadRunner: (f: Figure) => Promise<THREE.Group> = runnerModel, prepare?: (o: THREE.Object3D) => Promise<unknown>, layout = flat) =>
    new OthersLayer(riderAssets('homme'), layout, -1.6, undefined, () => new Promise(() => {}), prepare, loadRunner, undefined, () => new Promise(() => {}));
  /** Ce que dessine chaque corps de la scène : un coureur à pied n'a pas de vélo. */
  const bodies = (l: OthersLayer) => l.group.children.map((g) => (has(g, BIKE_NODE.crankset) ? 'vélo' : 'pied'));

  /** La couche, le coureur à pied déjà chargé et dessiné. */
  async function running(l = withRunner(), more: Partial<RemoteRiderView> = {}) {
    l.place(0.016, [onFoot(1, 3, more)], self);
    await flush();
    l.place(0.016, [onFoot(1, 3, more)], self);
    return l;
  }

  it('un coureur run est un Runner, sans vélo', async () => {
    const l = await running();
    expect(bodies(l)).toEqual(['pied']);
    expect(has(l.group.children[0]!, 'à pied')).toBe(true);
    expect(l.group.children).toHaveLength(1);
    expect(l.state()).toEqual([{ slot: 1, sport: 'run', prints: true, wearer: 'C1', jersey: kitFor(1).jersey!.color }]);
  });

  it('il passe de bike à run puis revient : toujours un seul corps dans group', async () => {
    const l = withRunner();
    const riderGone = spyOn(Rider.prototype, 'dispose');
    const runnerGone = spyOn(Runner.prototype, 'dispose');
    l.place(0.016, [rider(1, 3)], self);
    expect(bodies(l)).toEqual(['vélo']);
    l.place(0.016, [onFoot(1)], self);
    await flush();
    l.place(0.016, [onFoot(1)], self);
    expect(bodies(l)).toEqual(['pied']);
    expect(riderGone).toHaveBeenCalledTimes(1);
    l.place(0.016, [rider(1, 3)], self);
    expect(bodies(l)).toEqual(['vélo']);
    expect(runnerGone).toHaveBeenCalledTimes(1);
    expect(l.state()[0]!.sport).toBe('bike');
    expect(l.count).toBe(1);
  });

  it('le modèle du coureur pas encore chargé : il garde son corps d’avant, tel qu’il était', () => {
    const l = withRunner(() => new Promise(() => {}));
    l.place(0.016, [rider(1, 3)], self);
    const group = l.group.children[0]!;
    const paint = spyOn(RegionMaterial.prototype, 'paint');
    l.place(0.016, [onFoot(1)], self);
    expect(l.group.children).toEqual([group]);
    expect(bodies(l)).toEqual(['vélo']);
    expect(paint).not.toHaveBeenCalled(); // son vélo garde sa tenue de vélo
  });

  it('un arrivant à pied attend son modèle, sans passer par le vélo', async () => {
    const l = withRunner();
    expect(l.place(0.016, [onFoot(1)], self)).toEqual([]);
    await flush();
    expect(l.place(0.016, [onFoot(1)], self)).toHaveLength(1);
    expect(bodies(l)).toEqual(['pied']);
  });

  it('en échec : dessiné à vélo, et le chargement n’est pas relancé à chaque image', async () => {
    spyOn(console, 'warn').mockImplementation(() => {});
    const load = vi.fn(() => Promise.reject(new Error('hors ligne')));
    const l = withRunner(load);
    const animate = spyOn(Rider.prototype, 'animate');
    l.place(0.016, [onFoot(1)], self);
    await flush();
    for (let i = 0; i < 3; i++) l.place(0.016, [onFoot(1)], self);
    await flush();
    l.place(0.016, [onFoot(1)], self);
    expect(load).toHaveBeenCalledTimes(1);
    expect(bodies(l)).toEqual(['vélo']);
    expect(animate.mock.calls.at(-1)![1]).toBe(85); // 170 pas par minute : une jambe fait 85 tours
    expect((animate.mock.contexts.at(-1) as Rider).material.worn.frame).toEqual(kitFor(1).frame); // un vélo à la couleur de la salle
  });

  it('un modèle incomplet vaut un échec', async () => {
    spyOn(console, 'warn').mockImplementation(() => {});
    const l = await running(withRunner(() => Promise.resolve(new THREE.Group()), () => Promise.resolve()));
    expect(bodies(l)).toEqual(['vélo']);
  });

  it('aucun coureur run : loadRunner jamais appelé', () => {
    const load = vi.fn(runnerModel);
    const l = withRunner(load);
    l.place(0.016, [rider(1, 3), rider(2, 6, 'f')], self);
    l.place(0.016, [rider(1, 3), rider(2, 6, 'f')], self);
    expect(load).not.toHaveBeenCalled();
  });

  it('il ne paraît qu’une fois compilé, et la matière compilée reste tant que la couche vit', async () => {
    let compiled!: () => void;
    const prepare = vi.fn(() => new Promise<void>((r) => (compiled = r)));
    const l = withRunner(runnerModel, prepare);
    const gone = spyOn(Runner.prototype, 'dispose');
    l.place(0.016, [rider(1, 3)], self);
    l.place(0.016, [onFoot(1)], self);
    await flush();
    l.place(0.016, [onFoot(1)], self);
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(bodies(l)).toEqual(['vélo']);
    compiled();
    await flush();
    l.place(0.016, [onFoot(1)], self);
    expect(bodies(l)).toEqual(['pied']);
    l.place(0.016, [], self);
    expect(gone).toHaveBeenCalledTimes(1); // le coureur parti, pas le modèle compilé
    l.dispose();
    expect(gone).toHaveBeenCalledTimes(2);
  });

  it('la couche jetée pendant le chargement ne prépare rien', async () => {
    const prepare = vi.fn(() => Promise.resolve());
    const l = withRunner(runnerModel, prepare);
    l.place(0.016, [onFoot(1)], self);
    l.dispose();
    await flush();
    expect(prepare).not.toHaveBeenCalled();
  });

  it('marche ou court selon sa vitesse, au rythme de sa cadence, debout à l’arrêt', async () => {
    const animate = spyOn(Runner.prototype, 'animate');
    const l = await running();
    const last = () => animate.mock.calls.at(-1)!.slice(1);
    expect(last()).toEqual([170, 'run', 3]);
    l.place(0.016, [onFoot(1, 3, { speedMs: 1.3, cadenceRpm: 110 })], self);
    expect(last()).toEqual([110, 'walk', 1.3]);
    l.place(0.016, [onFoot(1, 3, { riding: false })], self);
    expect(last()).toEqual([0, 'stand', 3]);
  });

  it('même place, même voie et même nom qu’un cycliste, mais reste debout sur un dévers', async () => {
    const banked = { surfaceAt: () => ({ lift: 0.5, bank: 0.3 }), roadY: () => 0 } as never;
    const up = (l: OthersLayer) => new THREE.Vector3(0, 1, 0).applyQuaternion(l.group.children[0]!.quaternion).y;
    const bike = withRunner(runnerModel, undefined, banked);
    const [onBike] = bike.place(0.016, [rider(1, 3)], self);
    expect(up(bike)).toBeLessThan(0.99);
    const foot = await running(withRunner(runnerModel, undefined, banked));
    expect(foot.place(0.016, [onFoot(1)], self)).toEqual([onBike]);
    expect(up(foot)).toBeCloseTo(1);
    expect(foot.headOf(1, new THREE.Vector3())).toBeDefined(); // la couronne du meneur s'y pose
  });

  it('change de personnage sur place, une fois le modèle de l’autre chargé', async () => {
    const l = await running(withRunner((f) => Promise.resolve(riderAssets(`à pied ${f}`).avatar)));
    const group = l.group.children[0]!;
    l.place(0.016, [onFoot(1, 3, { figure: 'f' })], self);
    expect(has(group, 'à pied m')).toBe(true);
    await flush();
    l.place(0.016, [onFoot(1, 3, { figure: 'f' })], self);
    expect(l.group.children).toEqual([group]);
    expect(has(group, 'à pied f')).toBe(true);
    expect(has(group, 'à pied m')).toBe(false);
  });

  it('seuls les plus proches montrent leur écusson ; la tenue repeint à son nom sans le recréer', async () => {
    const l = withRunner();
    const show = spyOn(Runner.prototype, 'showPrints');
    const all = (more: Partial<RemoteRiderView> = {}) => [1, 2, 3, 4].map((i) => onFoot(i, i * 3, more));
    l.place(0.016, all(), self);
    await flush();
    l.place(0.016, all(), self);
    expect(show.mock.calls.map((c) => c[0])).toEqual([true, true, true, false]);
    expect(l.state().map((s) => s.prints)).toEqual([true, true, true, false]);
    const groups = [...l.group.children];
    l.place(0.016, all({ outfit: { jersey: 'jersey-corail' } }), self);
    expect(l.group.children).toEqual(groups);
    expect(l.state().map((s) => [s.wearer, s.jersey])).toEqual([1, 2, 3, 4].map((i) => [`C${i}`, 0xff6b5a]));
  });

  /** Ce qui porte une ombre : les maillages d'un coureur, écusson compris. */
  const casting = (l: OthersLayer) => {
    let n = 0;
    l.group.traverse((o) => void ((o as THREE.Mesh).isMesh && o.castShadow && n++));
    return n;
  };
  const meshedRunner = () => {
    const avatar = riderAssets('à pied').avatar;
    avatar.add(new THREE.Mesh());
    return Promise.resolve(avatar);
  };

  it('setShadows vaut aussi pour les coureurs à pied, déjà là ou arrivés ensuite', async () => {
    const l = await running(withRunner(meshedRunner));
    expect(casting(l)).toBe(1);
    l.setShadows(false);
    expect(casting(l)).toBe(0);
    l.place(0.016, [onFoot(1), onFoot(2, 6)], self);
    expect(l.count).toBe(2);
    expect(casting(l)).toBe(0);
    l.setShadows(true);
    expect(casting(l)).toBe(2);
  });

  it('en doublant, s’oriente comme un cycliste mais ne se penche pas', async () => {
    const drift = () => 1.1;
    const l = await running();
    l.place(0.016, [onFoot(1)], self, undefined, undefined, drift);
    const q = l.group.children[0]!.quaternion;
    expect(new THREE.Vector3(0, 0, 1).applyQuaternion(q).z).toBeLessThan(-0.1); // cap vers +x : la gauche est −z
    expect(new THREE.Vector3(0, 1, 0).applyQuaternion(q).y).toBeCloseTo(1);
  });

  it('un cycliste au modèle complet mis de côté est libéré quand il part à pied', async () => {
    await preloadLogo('crest');
    const l = new OthersLayer(printable('complet'), flat, -1.6, undefined, () => Promise.resolve(printable('léger')), undefined, runnerModel, undefined, () => new Promise(() => {}));
    const near = [rider(1, 3), rider(2, 6), rider(3, 9), rider(10, 20)];
    const worn = (x: number) => ({ ...rider(9, x), outfit: { jersey: 'tenue-vert-blanc' } });
    l.place(0.016, [...near, worn(1)], self);
    await flush();
    l.place(0.016, [...near, worn(1)], self);
    l.place(0.016, [...near, worn(30)], self); // son modèle complet est mis de côté
    const gone = spyOn(Rider.prototype, 'dispose');
    const foot = [...near, onFoot(9, 30)];
    l.place(0.016, foot, self);
    expect(gone).not.toHaveBeenCalled(); // le modèle du coureur se charge : tout reste en place
    await flush();
    l.place(0.016, foot, self);
    expect(gone).toHaveBeenCalledTimes(2); // le complet mis de côté et l'allégé
    expect(l.count).toBe(5);
    expect(bodies(l).filter((b) => b === 'pied')).toHaveLength(1);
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
    const layer = new OthersLayer(riderAssets('homme'), flat, -1.6, undefined, () => new Promise(() => {}), prepare, full, undefined, lightened);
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

/** Le vélo de triathlon réduit à ses nœuds : les appuis des prolongateurs, ses options et un maillage de cadre. */
function triBike(marker = 'cadre-tri'): THREE.Group {
  const bike = riderAssets('').bike;
  const node = (name: string, at: [number, number, number] = [0, 0, 0]) => {
    const o = new THREE.Object3D();
    o.name = name;
    o.position.set(...at);
    bike.add(o);
  };
  node(BIKE_NODE.padL, [0.108, 0.915, 0.4]);
  node(BIKE_NODE.padR, [-0.108, 0.915, 0.4]);
  node(BIKE_NODE.gripL, [0.031, 1.022, 0.763]);
  node(BIKE_NODE.gripR, [-0.031, 1.022, 0.763]);
  for (const name of [BIKE_NODE.frontSpokes, BIKE_NODE.frontBatons, BIKE_NODE.rearSpokes, BIKE_NODE.rearDisc, BIKE_NODE.frontBottle, BIKE_NODE.rearBottle]) node(name);
  bike.add(Object.assign(new THREE.Mesh(), { name: marker }));
  return bike;
}

describe('OthersLayer : le vélo de triathlon des autres', () => {
  const spies: { mockRestore(): void }[] = [];
  afterEach(() => spies.splice(0).forEach((s) => s.mockRestore()));
  const self = new THREE.Vector3();
  const flush = () => new Promise((r) => setTimeout(r));
  const TRI = { bike: 'velo-triathlon', wheel: 'roue-pleine' };
  const onTri = (slot: number, x = 3, more: Partial<RemoteRiderView> = {}): RemoteRiderView => ({ ...rider(slot, x), outfit: TRI, ...more });
  const runnerModel = () => Promise.resolve(riderAssets('à pied').avatar);
  type Lighten = (bike: THREE.Group) => Promise<THREE.Group>;
  const never: Lighten = () => new Promise(() => {});
  const withTri = (load: () => Promise<THREE.Group> = () => Promise.resolve(triBike()), prepare?: (o: THREE.Object3D) => Promise<unknown>, lighten = never) =>
    new OthersLayer(riderAssets('homme'), flat, -1.6, undefined, () => new Promise(() => {}), prepare, runnerModel, { load, lighten });
  /** Le vélo et les options qu'on voit, coureur par coureur. */
  const bikes = (l: OthersLayer) => l.state().map((s) => [s.bike, ...(s.options ?? [])].join(' '));
  /** La couche, l'ami déjà dessiné sur le vélo de triathlon. */
  async function riding(l = withTri(), more: Partial<RemoteRiderView> = {}) {
    l.place(0.016, [onTri(1, 3, more)], self);
    await flush();
    l.place(0.016, [onTri(1, 3, more)], self);
    return l;
  }

  it('aucun ami sur ce vélo : il n’est jamais chargé, pas même pour un coureur à pied qui l’a au vestiaire', () => {
    const load = vi.fn(() => Promise.resolve(triBike()));
    const l = withTri(load);
    for (let i = 0; i < 3; i++) l.place(0.016, [rider(1, 3), onTri(2, 6, { sport: 'run' }), onTri(3, 500)], self);
    expect(load).not.toHaveBeenCalled();
  });

  it('un arrivant attend son vélo, puis roule dessus avec ses options et son nom', async () => {
    const load = vi.fn(() => Promise.resolve(triBike()));
    const l = withTri(load);
    expect(l.place(0.016, [onTri(1)], self)).toEqual([]);
    expect(l.place(0.016, [onTri(1)], self)).toEqual([]);
    await flush();
    expect(l.place(0.016, [onTri(1)], self)).toHaveLength(1);
    expect(bikes(l)).toEqual([`tri ${BIKE_NODE.rearDisc}`]);
    expect(l.state()[0]!.wearer).toBe('C1');
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('en changeant de vélo, il garde le sien le temps que l’autre soit chargé et compilé, puis revient à la route', async () => {
    let compiled!: () => void;
    const prepare = vi.fn(() => new Promise<void>((r) => (compiled = r)));
    const load = vi.fn(() => Promise.resolve(triBike()));
    const l = withTri(load, prepare);
    l.place(0.016, [rider(1, 3)], self);
    const group = l.group.children[0]!;
    l.place(0.016, [onTri(1)], self);
    await flush();
    l.place(0.016, [onTri(1)], self);
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(bikes(l)).toEqual(['road']); // pas encore compilé
    compiled();
    await flush();
    l.place(0.016, [onTri(1)], self);
    expect(l.group.children).toEqual([group]);
    expect(bikes(l)).toEqual([`tri ${BIKE_NODE.rearDisc}`]);
    expect(has(group, BIKE_NODE.padL)).toBe(true);
    l.place(0.016, [{ ...onTri(1), outfit: { bike: 'velo-triathlon', frontwheel: 'roue-batons', frontbottle: 'bidon-avant' } }], self);
    expect(bikes(l)).toEqual([`tri ${BIKE_NODE.frontBatons} ${BIKE_NODE.frontBottle}`]); // les options suivent
    l.place(0.016, [rider(1, 3)], self);
    expect(l.group.children).toEqual([group]);
    expect(bikes(l)).toEqual(['road']);
    expect(has(group, BIKE_NODE.padL)).toBe(false); // l'autre est retiré, pas empilé
    l.place(0.016, [onTri(1)], self);
    expect(bikes(l)).toEqual([`tri ${BIKE_NODE.rearDisc}`]); // déjà là : aussitôt
    expect(load).toHaveBeenCalledTimes(1);
    expect(prepare).toHaveBeenCalledTimes(1);
  });

  it('en échec : sur le vélo de route, et le chargement n’est pas relancé à chaque image', async () => {
    spies.push(vi.spyOn(console, 'warn').mockImplementation(() => {}));
    const load = vi.fn(() => Promise.reject(new Error('hors ligne')));
    const l = await riding(withTri(load));
    for (let i = 0; i < 3; i++) l.place(0.016, [onTri(1)], self);
    await flush();
    l.place(0.016, [onTri(1)], self);
    expect(load).toHaveBeenCalledTimes(1);
    expect(bikes(l)).toEqual(['road']);
  });

  it('un modèle incomplet vaut un échec', async () => {
    spies.push(vi.spyOn(console, 'warn').mockImplementation(() => {}));
    const l = await riding(withTri(() => Promise.resolve(new THREE.Group())));
    expect(bikes(l)).toEqual(['road']);
  });

  it('un coureur à pied qui remonte sur ce vélo reste à pied tant que le vélo n’est pas là', async () => {
    const l = withTri(() => new Promise(() => {}));
    l.place(0.016, [onTri(1, 3, { sport: 'run' })], self);
    await flush();
    l.place(0.016, [onTri(1, 3, { sport: 'run' })], self);
    l.place(0.016, [onTri(1)], self);
    expect(l.state().map((s) => s.sport)).toEqual(['run']);
    expect(l.group.children).toHaveLength(1);
  });

  it('au loin : le vélo de triathlon allégé, compilé avant de paraître, avec ses options', async () => {
    const compiled: THREE.Object3D[] = [];
    const prepare = vi.fn((o: THREE.Object3D) => {
      compiled.push(o);
      return Promise.resolve();
    });
    const lighten = vi.fn(() => Promise.resolve(triBike('cadre-léger')));
    const l = new OthersLayer(riderAssets('complet'), flat, -1.6, undefined, () => Promise.resolve(riderAssets('léger')), prepare, undefined, {
      load: () => Promise.resolve(triBike()),
      lighten,
    });
    const riders = [rider(1, 3), rider(2, 6), rider(3, 9), rider(4, 12), onTri(9, 30)];
    for (let i = 0; i < 6; i++) {
      l.place(0.016, riders, self);
      await flush();
    }
    const far = l.group.children.find((g) => g.position.x > 20)!;
    expect(has(far, 'cadre-léger')).toBe(true);
    expect(has(far, 'cadre-tri')).toBe(false);
    expect(has(far, 'léger')).toBe(true);
    expect(bikes(l).at(-1)).toBe(`tri ${BIKE_NODE.rearDisc}`);
    expect(lighten).toHaveBeenCalledTimes(1);
    expect(compiled.filter((o) => has(o, 'cadre-tri'))).toHaveLength(1);
    expect(compiled.filter((o) => has(o, 'cadre-léger'))).toHaveLength(1);
  });

  it('si le vélo allégé ne se fait pas : ses porteurs restent complets, et c’est dit, une fois', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    spies.push(warn);
    const lighten = vi.fn(() => Promise.reject(new Error('trop gros')));
    const l = withTri(undefined, undefined, lighten);
    const riders = [rider(1, 3), rider(2, 6), rider(3, 9), onTri(9, 30)];
    for (let i = 0; i < 6; i++) {
      l.place(0.016, riders, self);
      await flush();
    }
    expect(bikes(l).at(-1)).toBe(`tri ${BIKE_NODE.rearDisc}`);
    expect(lighten).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('sans ombres sur un appareil à la peine, vélo changé compris ; et la couche jetée libère tout', async () => {
    const l = withTri();
    l.setShadows(false);
    l.place(0.016, [rider(1, 3)], self);
    l.place(0.016, [onTri(1)], self);
    await flush();
    l.place(0.016, [onTri(1)], self);
    let casting = 0;
    l.group.traverse((o) => void (o.castShadow && casting++));
    expect(casting).toBe(0);
    const dispose = vi.spyOn(Rider.prototype, 'dispose');
    spies.push(dispose);
    l.dispose();
    expect(dispose).toHaveBeenCalledTimes(2); // le coureur, et celui qui a servi à compiler
  });

  it('la couche jetée pendant le chargement ne prépare rien', async () => {
    const prepare = vi.fn(() => Promise.resolve());
    const l = withTri(undefined, prepare);
    l.place(0.016, [onTri(1)], self);
    l.dispose();
    await flush();
    expect(prepare).not.toHaveBeenCalled();
  });
});
