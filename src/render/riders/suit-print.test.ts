import * as THREE from 'three/webgpu';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { RegionMaterial } from '../core/region-material';
import { ChestLogo, preloadLogo } from './chest-logo';
import { SuitPrint } from './suit-print';
import { REGION } from '../core/asset-contract';
import { wearerName } from './wearer-name';

/** Les textes écrits sur les canevas : on y lit le nom imprimé dans le dos. */
const written: string[] = [];
let canvases = 0;

/** Un canevas sans navigateur : son contexte accepte tout et retient les textes. */
function fakeCanvas() {
  canvases++;
  const canvas = { width: 0, height: 0, getContext: () => ctx };
  const gradient = { addColorStop: () => {} };
  const ctx: CanvasRenderingContext2D = new Proxy({} as Record<string | symbol, unknown>, {
    get: (target, key) => {
      if (key in target) return target[key];
      if (key === 'canvas') return canvas;
      if (key === 'fillText') return (text: string) => void written.push(text);
      if (key === 'measureText') return () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 });
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => gradient;
      return () => {};
    },
  }) as unknown as CanvasRenderingContext2D;
  return canvas;
}

/** Les abonnements au nom du compte encore ouverts. */
let open = 0;

beforeAll(() => {
  vi.stubGlobal('document', { createElement: fakeCanvas });
  vi.stubGlobal(
    'Image',
    class {
      width = 1;
      height = 1;
      onload?: () => void;
      set src(_url: string) {
        queueMicrotask(() => this.onload?.());
      }
    },
  );
  const subscribe = wearerName.subscribe;
  vi.spyOn(wearerName, 'subscribe').mockImplementation((l) => {
    open++;
    const stop = subscribe(l);
    return () => {
      open--;
      stop();
    };
  });
  wearerName.set('Tom');
});

afterAll(() => {
  wearerName.set('');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Le premier cas passe par le chargement différé de la combinaison : il doit rester en tête (le chargement est retenu).
describe('ChestLogo : le porteur de la combinaison', () => {
  it('garde le porteur à travers le chargement différé, et ne construit rien une fois jeté', async () => {
    const gone = new ChestLogo(new THREE.Group(), new RegionMaterial(), { logo: 'tri-france' });
    gone.dispose();
    new ChestLogo(new THREE.Group(), new RegionMaterial(), { logo: 'tri-france', wearer: 'Léa' });
    await preloadLogo('tri-france');
    expect(written).toContain('LÉA');
    expect(written).not.toContain('TOM');
    expect(open).toBe(0);
    expect(canvases).toBeGreaterThan(0);
  });

  it('jeté, il se désabonne ; repeint après, il ne construit plus rien', () => {
    const material = new RegionMaterial();
    const logo = new ChestLogo(new THREE.Group(), material, { logo: 'tri-france' });
    expect(open).toBe(1);
    logo.dispose();
    expect(open).toBe(0);
    const before = canvases;
    material.paint({ logo: 'tri-dynamos' });
    expect(canvases).toBe(before);
    expect(open).toBe(0);
  });
});

describe('SuitPrint : le nom dans le dos', () => {
  it('avec un porteur nommé, ne s’abonne pas à wearerName et n’écrit que son nom', () => {
    const suit = new SuitPrint([]);
    written.length = 0;
    suit.apply('tri-france', true, 'Léa');
    expect(open).toBe(0);
    wearerName.set('Thomas');
    expect(written).toEqual(['LÉA']);
    wearerName.set('Tom');
    suit.apply(undefined);
  });

  it('un porteur sans nom n’affiche pas le mien', () => {
    const suit = new SuitPrint([]);
    written.length = 0;
    suit.apply('tri-france', true, '');
    expect(open).toBe(0);
    expect(written).toEqual([]);
    suit.apply(undefined);
  });

  it('la même combinaison change de porteur sans être reconstruite', () => {
    const suit = new SuitPrint([]);
    suit.apply('tri-france', true, 'Léa');
    const before = canvases;
    written.length = 0;
    suit.apply('tri-france', true, 'Max');
    expect(written).toEqual(['MAX']);
    expect(canvases).toBe(before);
    suit.apply(undefined);
  });

  it('sans porteur, suit mon nom ; retirée, se désabonne', () => {
    const suit = new SuitPrint([]);
    written.length = 0;
    suit.apply('tri-france');
    expect(open).toBe(1);
    wearerName.set('Thomas');
    expect(written).toEqual(['TOM', 'THOMAS']);
    suit.apply(undefined);
    expect(open).toBe(0);
    wearerName.set('Tom');
  });
});

/** Un personnage réduit à deux triangles de maillot sur le buste, devant et derrière : de quoi poser écusson et combinaison. */
function figure(): THREE.Group {
  const root = new THREE.Group();
  // Le buste d'abord (celui qui porte les triangles), puis les membres que la combinaison cherche.
  const bones = ['chest', 'upperarm_l', 'upperarm_r', 'thigh_l', 'thigh_r'].map((name) => Object.assign(new THREE.Bone(), { name }));
  const g = new THREE.BufferGeometry();
  const set = (name: string, size: number, values: number[]) => g.setAttribute(name, new THREE.Float32BufferAttribute(values, size));
  const triangle = [-0.05, 0.05, 0, 0.05, 0.05, 0, 0, 0.12, 0];
  set('position', 3, [...triangle, ...triangle]);
  set('normal', 3, [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, -1, 0, 0, -1]);
  set('_region', 1, new Array(6).fill(REGION.jersey));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(24).fill(0), 4));
  set('skinWeight', 4, [0, 1, 2, 3, 4, 5].flatMap(() => [1, 0, 0, 0]));
  g.setIndex([0, 1, 2, 3, 5, 4]);
  const body = new THREE.SkinnedMesh(g);
  body.name = 'corps';
  root.add(...bones, body);
  body.bind(new THREE.Skeleton(bones), new THREE.Matrix4());
  return root;
}

/** Les écussons et dessins posés sur le personnage (tout ce qui n'est pas le corps). */
function prints(root: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  root.traverse((o) => void ((o as THREE.Mesh).isMesh && o.name !== 'corps' && out.push(o as THREE.Mesh)));
  return out;
}
/** Ceux qui se dessineraient : visibles, et tous leurs parents aussi. */
const visible = (root: THREE.Object3D) =>
  prints(root).filter((m) => {
    for (let o: THREE.Object3D | null = m; o; o = o.parent) if (!o.visible) return false;
    return true;
  });

/** Une préparation tenue à la main : `done` la termine. */
function preparer() {
  const calls: THREE.Object3D[] = [];
  const waiting: (() => void)[] = [];
  const prepare = vi.fn((o: THREE.Object3D) => {
    calls.push(o);
    return new Promise<void>((resolve) => waiting.push(resolve));
  });
  const done = async () => {
    for (const r of waiting.splice(0)) r();
    await new Promise((r) => setTimeout(r));
  };
  return { prepare, calls, done };
}

/** Les libérations des matières des dessins posés en ce moment. */
function freed(root: THREE.Object3D) {
  const spy = vi.fn();
  for (const material of new Set(prints(root).map((m) => m.material as THREE.Material))) material.addEventListener('dispose', spy);
  return spy;
}

const suit = { logo: 'tri-france', wearer: 'Léa' } as const;

describe('ChestLogo : la préparation avant l’affichage', () => {
  beforeAll(() => preloadLogo('tri-france'));

  it('la combinaison reste cachée tant qu’elle n’est pas compilée', async () => {
    const f = figure();
    const p = preparer();
    new ChestLogo(f, new RegionMaterial(), suit, p.prepare);
    expect(p.prepare).toHaveBeenCalled();
    expect(prints(f).length).toBeGreaterThan(2);
    expect(visible(f)).toEqual([]);
    await p.done();
    expect(visible(f).length).toBeGreaterThan(2);
  });

  it('sans préparation, elle se montre aussitôt', () => {
    const f = figure();
    new ChestLogo(f, new RegionMaterial(), suit);
    expect(visible(f).length).toBeGreaterThan(2);
  });

  it('cachée puis remontrée, elle n’est ni redessinée ni recompilée', async () => {
    const f = figure();
    const p = preparer();
    const logo = new ChestLogo(f, new RegionMaterial(), suit, p.prepare);
    await p.done();
    const [before, drawn, calls] = [prints(f), canvases, p.prepare.mock.calls.length];
    logo.show(false);
    expect(visible(f)).toEqual([]);
    logo.show(true);
    expect(visible(f).length).toBeGreaterThan(2);
    expect(prints(f)).toEqual(before);
    expect(canvases).toBe(drawn);
    expect(p.prepare).toHaveBeenCalledTimes(calls);
  });

  it('jetée pendant la préparation : retirée tout de suite, libérée une fois la préparation finie', async () => {
    const f = figure();
    const p = preparer();
    const logo = new ChestLogo(f, new RegionMaterial(), suit, p.prepare);
    const spy = freed(f);
    logo.dispose();
    expect(prints(f)).toEqual([]);
    expect(spy).not.toHaveBeenCalled(); // la compilation en cours renverrait ses textures à la puce
    await p.done();
    expect(spy).toHaveBeenCalled();
    expect(prints(f)).toEqual([]);
  });

  it('changée pendant la préparation : la nouvelle attend que l’ancienne soit prête, puis se prépare', async () => {
    const f = figure();
    const p = preparer();
    const material = new RegionMaterial();
    new ChestLogo(f, material, suit, p.prepare);
    const spy = freed(f);
    material.paint({ logo: 'tri-dynamos', wearer: 'Léa' });
    expect(spy).not.toHaveBeenCalled();
    expect(visible(f)).toEqual([]);
    await p.done();
    expect(spy).toHaveBeenCalled();
    expect(visible(f)).toEqual([]);
    await p.done();
    expect(visible(f).length).toBeGreaterThan(2);
  });

  it('une préparation qui échoue ne la cache pas pour de bon', async () => {
    const f = figure();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const prepare = vi.fn(() => Promise.reject(new Error('GPU perdu')));
    new ChestLogo(f, new RegionMaterial(), suit, prepare);
    await new Promise((r) => setTimeout(r));
    expect(visible(f).length).toBeGreaterThan(2);
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('l’écusson attend lui aussi sa préparation', async () => {
    const load = vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockImplementation(async () => new THREE.Texture() as THREE.Texture<HTMLImageElement>);
    await preloadLogo('crest');
    const f = figure();
    const p = preparer();
    new ChestLogo(f, new RegionMaterial(), { logo: 'crest' }, p.prepare);
    expect(visible(f)).toEqual([]);
    await p.done();
    expect(visible(f)).toHaveLength(1);
    load.mockRestore();
  });
});
