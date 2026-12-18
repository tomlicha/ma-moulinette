import { describe, expect, it, vi } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { Decor, DECOR_LOW } from './decor';
import * as verges from './verges';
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
