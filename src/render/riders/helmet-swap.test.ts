import * as THREE from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { REGION } from '../core/asset-contract';
import { RegionMaterial } from '../core/region-material';
import { HelmetSwap } from './helmet-swap';

/** Un personnage réduit à son os de tête, et une coque déjà chargée ou pas encore. */
function setup({ loaded = true, light = false } = {}) {
  const figure = new THREE.Group();
  const head = new THREE.Object3D();
  head.name = 'head';
  figure.add(head);
  figure.userData.light = light;
  const material = new RegionMaterial();
  const shell = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1));
  let here = loaded;
  const load = vi.fn(async () => {
    here = true;
    return shell;
  });
  const ready = vi.fn(() => (here ? shell : undefined));
  const swap = new HelmetSwap(figure, material, () => true, load, ready);
  const hidden = () => (['helmet', 'helmetAlt', 'helmetLiner'] as const).every((r) => material.shown[REGION[r]] === 0);
  return { head, material, swap, load, ready, hidden };
}

describe('HelmetSwap : la coque d’un autre modèle de casque', () => {
  it('sans autre modèle, rien n’est chargé ni caché', () => {
    const { head, load, ready, hidden, material } = setup();
    material.paint({ helmetModel: 'aero' });
    expect(head.children).toHaveLength(0);
    expect(load).not.toHaveBeenCalled();
    expect(ready).not.toHaveBeenCalled();
    expect(hidden()).toBe(false);
  });

  it('porté, il se pose sur la tête avec la matière du personnage et cache la coque d’origine ; les sangles restent', () => {
    const { head, material, hidden } = setup();
    material.paint({ helmetModel: 'climb' });
    expect(head.children).toHaveLength(1);
    expect((head.children[0] as THREE.Mesh).material).toBe(material);
    expect(head.children[0]!.castShadow).toBe(true);
    expect(hidden()).toBe(true);
    expect(material.shown[REGION.liner]).toBe(1);
    material.paint({ helmetModel: 'climb', helmet: { color: 0x112233 } });
    expect(head.children).toHaveLength(1);
    expect(hidden()).toBe(true);
    expect(material.regionColors[REGION.shell]!.getHex()).toBe(0x112233);
  });

  it('le chrono a sa visière : il remplace les lunettes, qui reviennent avec un autre casque', () => {
    const { material } = setup();
    const glasses = () => [material.shown[REGION.lens], material.shown[REGION.eyewear]];
    material.paint({ helmetModel: 'chrono' });
    expect(glasses()).toEqual([0, 0]);
    material.paint({ helmetModel: 'climb' });
    expect(glasses()).toEqual([1, 1]);
  });

  it('le temps qu’il arrive, la coque d’origine reste : jamais de tête nue', async () => {
    const { head, material, load, hidden } = setup({ loaded: false });
    material.paint({ helmetModel: 'climb' });
    expect(head.children).toHaveLength(0);
    expect(hidden()).toBe(false);
    await vi.waitFor(() => expect(head.children).toHaveLength(1));
    expect(load).toHaveBeenCalledWith('climb', false);
    expect(hidden()).toBe(true);
  });

  it('un coureur vu de loin demande la coque allégée', () => {
    const { material, load } = setup({ loaded: false, light: true });
    material.paint({ helmetModel: 'climb' });
    expect(load).toHaveBeenCalledWith('climb', true);
  });

  it('retiré avant d’arriver, rien ne se pose ; retiré après, la coque d’origine revient', async () => {
    const { head, material, hidden } = setup({ loaded: false });
    material.paint({ helmetModel: 'climb' });
    material.paint({});
    await new Promise((r) => setTimeout(r));
    expect(head.children).toHaveLength(0);
    material.paint({ helmetModel: 'climb' });
    expect(head.children).toHaveLength(1);
    material.paint({});
    expect(head.children).toHaveLength(0);
    expect(hidden()).toBe(false);
  });

  it('libéré (le personnage change), il ne pose plus rien', async () => {
    const { head, material, swap } = setup({ loaded: false });
    material.paint({ helmetModel: 'climb' });
    swap.dispose();
    await new Promise((r) => setTimeout(r));
    expect(head.children).toHaveLength(0);
  });
});
