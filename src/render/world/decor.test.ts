import type * as THREE from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { Decor, DECOR_LOW } from './decor';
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

  it('ne touche à rien hors de la saison', () => {
    const d = lots(new Decor(layout, DECOR_LOW, 200, 80, [], WinterMask.of(layout, false)));
    for (const lot of [...d.firs, ...d.leaves, ...d.rocks]) expect(snowy(lot.shape)).toBe(false);
  });
});
