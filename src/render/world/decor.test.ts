import type * as THREE from 'three/webgpu';
import { Matrix4, Vector3 } from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { Decor, DECOR_HIGH, DECOR_LOW } from './decor';
import * as verges from './verges';
import { WinterMask } from './winter';
import { WorldLayout } from './world-layout';

vi.mock('./verges', async (original) => {
  const real = await original<typeof verges>();
  return { ...real, strewVergesSteps: vi.fn(real.strewVergesSteps) };
});

describe('les abords dans le décor', () => {
  const layout = new WorldLayout(COL_DES_ERABLES);
  const strew = vi.mocked(verges.strewVergesSteps);

  it('se sèment à une autre image que les arbres du morceau, puis finissent par y être tous', () => {
    const decor = new Decor(layout, DECOR_LOW, 200);
    const p = layout.network.edges.get('vallee')!.pointAt(600);
    strew.mockClear();
    decor.update(p.x, p.z); // sème un morceau : arbres, rochers, herbes
    expect(strew).not.toHaveBeenCalled();
    let calls = 1;
    for (let i = 0; i < 200; i++) {
      const before = strew.mock.calls.length;
      decor.update(p.x, p.z);
      expect(strew.mock.calls.length - before).toBeLessThanOrEqual(1); // un morceau d'abords par image au plus
      calls = strew.mock.calls.length;
    }
    expect(calls).toBeGreaterThan(3);
  });

  it('s’étalent sur plusieurs images', () => {
    const decor = new Decor(layout, DECOR_LOW, 200);
    const p = layout.network.edges.get('vallee')!.pointAt(600);
    strew.mockClear();
    let images = 0;
    while (strew.mock.calls.length < 2 && images < 5000) {
      decor.update(p.x, p.z);
      images++;
    }
    // Le second morceau d'abords ne commence qu'une fois le premier fini.
    const first = strew.mock.invocationCallOrder[0]!;
    expect(strew.mock.invocationCallOrder[1]!).toBeGreaterThan(first);
    expect(images).toBeGreaterThan(2);
  });

  it('ne renvoient à la carte graphique que les places occupées, pas toute la capacité des lots', () => {
    const decor = new Decor(layout, DECOR_LOW, 200);
    const p = layout.network.edges.get('vallee')!.pointAt(600);
    decor.prime(p.x, p.z);
    const q = layout.network.edges.get('vallee')!.pointAt(640);
    for (let i = 0; i < 200; i++) decor.update(q.x, q.z); // recopie les lots une seconde fois
    const meshes = decor.group.children as THREE.InstancedMesh[];
    expect(meshes.some((m) => m.count > 0 && m.count < m.instanceMatrix.count)).toBe(true);
    for (const m of meshes) {
      // Un lot vide ne se renvoie pas : sans plage, three.js enverrait tout le tableau.
      expect(m.instanceMatrix.updateRanges).toEqual(m.count ? [{ start: 0, count: m.count * 16 }] : []);
      if (m.instanceColor) expect(m.instanceColor.updateRanges).toEqual(m.count ? [{ start: 0, count: m.count * 3 }] : []);
      if (!m.count) expect(m.instanceMatrix.version).toBe(0);
    }
  });

  it('sont tous là après la préparation de la vue', () => {
    const decor = new Decor(layout, DECOR_LOW, 200);
    const p = layout.network.edges.get('vallee')!.pointAt(600);
    strew.mockClear();
    decor.prime(p.x, p.z);
    const primed = strew.mock.calls.length;
    decor.update(p.x, p.z);
    expect(primed).toBeGreaterThan(3);
    expect(strew.mock.calls.length).toBe(primed);
  });
});

describe('le décor en hiver', () => {
  const layout = new WorldLayout(COL_DES_ERABLES);
  type Lots = Record<'firs' | 'leaves' | 'rocks' | 'tufts', { shape: THREE.InstancedMesh; trunk?: THREE.InstancedMesh }[]>;
  const lots = (d: Decor) => d as unknown as Lots;
  const snowy = (m: THREE.InstancedMesh) => (m.material as THREE.Material).userData.snow === true;

  it('pose la neige sur les couronnes et les rochers, pas sur les troncs ni les herbes', () => {
    const d = lots(new Decor(layout, DECOR_LOW, 200, 80, [], WinterMask.of(layout, true)));
    for (const lot of [...d.firs, ...d.leaves, ...d.rocks]) expect(snowy(lot.shape)).toBe(true);
    for (const lot of [...d.firs, ...d.leaves]) if (lot.trunk) expect(snowy(lot.trunk)).toBe(false);
    for (const lot of d.tufts) expect(snowy(lot.shape)).toBe(false);
    // La neige des sapins suit la hauteur dans chaque étage : l'attribut doit survivre à la fusion des cônes.
    for (const lot of d.firs) expect(lot.shape.geometry.getAttribute('tierTop')).toBeDefined();
  });

  it('ne laisse ni herbes ni fleurs dépasser de la neige', () => {
    const p = layout.network.edges.get('tremblant-station')!.pointAt(100);
    const winter = WinterMask.of(layout, true);
    expect(winter.at(p.x, p.z)).toBe(1);
    const snowy = new Decor(layout, DECOR_HIGH, 300, 80, [], winter);
    snowy.prime(p.x, p.z);
    const green = new Decor(layout, DECOR_HIGH, 300, 80, [], WinterMask.of(layout, false));
    green.prime(p.x, p.z);
    expect(green.counts().tufts).toBeGreaterThan(0);
    expect(snowy.counts().tufts).toBe(0);
  });

  it('ne touche à rien hors de la saison', () => {
    const d = lots(new Decor(layout, DECOR_LOW, 200, 80, [], WinterMask.of(layout, false)));
    for (const lot of [...d.firs, ...d.leaves, ...d.rocks]) expect(snowy(lot.shape)).toBe(false);
  });
});

describe('la densité du décor', () => {
  const layout = new WorldLayout(COL_DES_ERABLES);
  const at = (id: string, s: number) => layout.network.edges.get(id)!.pointAt(s);
  const sown = (opts: typeof DECOR_HIGH, id: string, s: number) => {
    const d = new Decor(layout, opts, 300);
    const p = at(id, s);
    d.prime(p.x, p.z);
    return d;
  };

  it('l’ordinateur sème plus d’herbes et d’arbres que les écrans tactiles, et des buissons', () => {
    const high = sown(DECOR_HIGH, 'vallee', 600).counts();
    const low = sown(DECOR_LOW, 'vallee', 600).counts();
    expect(high.tufts).toBeGreaterThan(low.tufts);
    expect(high.trees).toBeGreaterThan(low.trees);
    expect(high.bushes).toBeGreaterThan(0);
    expect(low.bushes).toBeGreaterThan(0);
  });

  it('pose les buissons bas, la couronne au sol', () => {
    const spots = sown(DECOR_HIGH, 'vallee', 600).bushSpots();
    expect(spots.length).toBeGreaterThan(0);
    for (const b of spots) {
      expect(b.scale).toBeGreaterThanOrEqual(0.28);
      expect(b.scale).toBeLessThanOrEqual(0.46);
      expect(b.y).toBeLessThanOrEqual(b.ground - 0.1); // enfoncé : le bas de la couronne touche le sol
    }
  });

  it('garde les herbes basses', () => {
    const d = sown(DECOR_HIGH, 'vallee', 600) as unknown as { tufts: { shape: THREE.InstancedMesh; n: number }[] };
    const m = new Matrix4();
    const s = new Vector3();
    let highest = 0;
    for (const lot of d.tufts)
      for (let i = 0; i < lot.n; i++) {
        lot.shape.getMatrixAt(i, m);
        s.setFromMatrixScale(m);
        highest = Math.max(highest, s.y);
      }
    expect(highest).toBeGreaterThan(0);
    expect(highest).toBeLessThanOrEqual(0.6);
  });

  it('ne met pas de buisson en ville', () => {
    for (const b of sown(DECOR_HIGH, 'montreal-parc', 300).bushSpots()) expect(layout.urbanAt(layout.nearestRoad(b.x, b.z))).toBe(0);
  });

  it('ne met pas de buisson dans l’eau ni sur la grève', () => {
    const water = { sd: Infinity, level: 0, beach: 0 };
    for (const [id, s] of [['vallee', 600], ['vallee', 2500]] as const)
      for (const b of sown(DECOR_HIGH, id, s).bushSpots()) expect(layout.waterAt(b.x, b.z, water).sd).toBeGreaterThanOrEqual(7);
  });
});
