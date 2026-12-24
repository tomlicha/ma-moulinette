import * as THREE from 'three/webgpu';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { RegionMaterial } from '../core/region-material';
import { drain, type Steps } from '../../shared/util/background';
import { SUIT_ART } from './suit-art';
import { ChestLogo, preloadLogo } from './chest-logo';
import { SuitPrint } from './suit-print';
import { REGION } from '../core/asset-contract';
import { wearerName } from './wearer-name';

/** Les textes écrits sur les canevas : on y lit le nom imprimé dans le dos. */
const written: string[] = [];
let canvases = 0;

/** Les canevas créés, et les textes écrits sur chacun. */
const made: { texts: string[] }[] = [];

/** Un canevas sans navigateur : son contexte accepte tout et retient les textes. */
function fakeCanvas() {
  canvases++;
  const canvas = { width: 0, height: 0, texts: [] as string[], getContext: () => ctx };
  made.push(canvas);
  const gradient = { addColorStop: () => {} };
  const ctx: CanvasRenderingContext2D = new Proxy({} as Record<string | symbol, unknown>, {
    get: (target, key) => {
      if (key in target) return target[key];
      if (key === 'canvas') return canvas;
      if (key === 'fillText') return (text: string) => void (written.push(text), canvas.texts.push(text));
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
/** Toutes les étapes d'un coup : pour les cas qui portent sur la compilation, pas sur les tranches. */
const atOnce = (steps: Steps) => Promise.resolve(void drain(steps));

describe('ChestLogo : la préparation avant l’affichage', () => {
  beforeAll(() => preloadLogo('tri-france'));

  it('la combinaison reste cachée tant qu’elle n’est pas compilée', async () => {
    const f = figure();
    const p = preparer();
    new ChestLogo(f, new RegionMaterial(), suit, p.prepare, atOnce);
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
    const logo = new ChestLogo(f, new RegionMaterial(), suit, p.prepare, atOnce);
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
    const logo = new ChestLogo(f, new RegionMaterial(), suit, p.prepare, atOnce);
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
    new ChestLogo(f, material, suit, p.prepare, atOnce);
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
    new ChestLogo(f, new RegionMaterial(), suit, prepare, atOnce);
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

/** Des tranches tenues à la main : `step` avance d'une étape, `finish` termine tout ce qui est en route. */
function slicer() {
  const jobs: { steps: Steps; end: () => void; fail: (e: unknown) => void }[] = [];
  const slice = vi.fn((steps: Steps) => new Promise<void>((end, fail) => void jobs.push({ steps, end, fail })));
  const tick = () => new Promise((r) => setTimeout(r));
  /** Une étape de la construction `job` ; faux quand elle n'en a plus. */
  const step = (job = 0) => {
    const { steps, end, fail } = jobs[job]!;
    try {
      if (!steps.next().done) return true;
      end();
    } catch (e) {
      fail(e);
    }
    return false;
  };
  const finish = async () => {
    for (let i = 0; i < jobs.length; i++) while (step(i));
    await tick();
  };
  return { slice, step, finish };
}

/** Les textes des dessins qui se montrent. */
const shownTexts = (root: THREE.Object3D) => visible(root).flatMap((m) => ((m.material as THREE.MeshStandardMaterial).map?.image as { texts?: string[] } | undefined)?.texts ?? []);

/** Les canevas créés depuis `from` dont aucune texture n'a été libérée. */
function kept(from: number, disposed: { mock: { contexts: unknown[] } }) {
  const freed = new Set(disposed.mock.contexts.map((t) => (t as THREE.Texture).image as unknown));
  return made.slice(from).filter((c) => !freed.has(c));
}

const prepared = () => Promise.resolve();

describe('ChestLogo : la combinaison d’un ami se construit par tranches', () => {
  beforeAll(() => preloadLogo('tri-france'));

  it('au plus un canevas par étape, et rien n’est posé avant la fin', async () => {
    const f = figure();
    const s = slicer();
    const prepare = vi.fn(prepared);
    new ChestLogo(f, new RegionMaterial(), suit, prepare, s.slice);
    const badges = prints(f).length;
    let steps = 0;
    for (;;) {
      const before = canvases;
      const more = s.step();
      expect(canvases - before).toBeLessThanOrEqual(1);
      if (!more) break;
      steps++;
      if (prints(f).length > badges) break; // la dernière étape pose tout d'un coup
      expect(visible(f)).toEqual([]);
      expect(prepare).not.toHaveBeenCalled();
    }
    expect(steps).toBeGreaterThan(6); // les canevas, puis une étape par dessin posé
    await s.finish();
    expect(prepare).toHaveBeenCalled();
    expect(visible(f).length).toBeGreaterThan(2);
    expect(s.slice).toHaveBeenCalledTimes(1);
  });

  it('sans préparation (mon coureur), elle se construit d’un bloc', () => {
    const f = figure();
    const s = slicer();
    new ChestLogo(f, new RegionMaterial(), suit, undefined, s.slice);
    expect(s.slice).not.toHaveBeenCalled();
    expect(visible(f).length).toBeGreaterThan(2);
  });

  it('jetée à mi-construction : arrêtée, rien de posé, rien de gardé', async () => {
    const f = figure();
    const s = slicer();
    const prepare = vi.fn(prepared);
    const disposed = vi.spyOn(THREE.Texture.prototype, 'dispose');
    const from = made.length;
    const logo = new ChestLogo(f, new RegionMaterial(), suit, prepare, s.slice);
    for (let i = 0; i < 6; i++) s.step();
    logo.dispose();
    const drawn = made.length;
    expect(s.step()).toBe(false);
    await s.finish();
    expect(made.length).toBe(drawn);
    expect(drawn).toBeGreaterThan(from);
    expect(kept(from, disposed)).toEqual([]);
    expect(prints(f)).toEqual([]);
    expect(prepare).not.toHaveBeenCalled();
    expect(open).toBe(0);
    disposed.mockRestore();
  });

  it('combinaison changée à mi-construction : la première est abandonnée, seule la nouvelle paraît', async () => {
    const f = figure();
    const s = slicer();
    const material = new RegionMaterial();
    const disposed = vi.spyOn(THREE.Texture.prototype, 'dispose');
    const from = made.length;
    new ChestLogo(f, material, suit, prepared, s.slice);
    for (let i = 0; i < 4; i++) s.step();
    const half = made.length;
    material.paint({ logo: 'tri-dynamos', wearer: 'Léa' });
    expect(s.step(0)).toBe(false);
    expect(kept(from, disposed).filter((c) => made.indexOf(c) < half)).toEqual([]);
    disposed.mockRestore();
    await s.finish();
    expect(s.slice).toHaveBeenCalledTimes(2);
    expect(shownTexts(f)).toContain('DYNAMOS');
  });

  it('porteur renommé à mi-construction : l’ancien nom ne paraît jamais', async () => {
    const f = figure();
    const s = slicer();
    const material = new RegionMaterial();
    new ChestLogo(f, material, suit, prepared, s.slice);
    for (let i = 0; i < 4; i++) s.step(); // le dos de Léa est déjà dessiné
    material.paint({ logo: 'tri-france', wearer: 'Max' });
    await s.finish();
    expect(shownTexts(f)).toContain('MAX');
    expect(shownTexts(f)).not.toContain('LÉA');
  });

  it('combinaison retirée à mi-construction : rien ne paraît après coup', async () => {
    const f = figure();
    const s = slicer();
    const material = new RegionMaterial();
    new ChestLogo(f, material, suit, prepared, s.slice);
    const badges = prints(f).length;
    for (let i = 0; i < 9; i++) s.step();
    material.paint({ wearer: 'Léa' });
    await s.finish();
    expect(prints(f)).toHaveLength(badges);
    expect(visible(f)).toEqual([]);
  });

  it('les couleurs changent, pas la combinaison : sa construction continue', async () => {
    const f = figure();
    const s = slicer();
    const material = new RegionMaterial();
    new ChestLogo(f, material, suit, prepared, s.slice);
    for (let i = 0; i < 4; i++) s.step();
    material.paint({ ...suit, shorts: { color: 0xff0000 } });
    await s.finish();
    expect(s.slice).toHaveBeenCalledTimes(1);
    expect(visible(f).length).toBeGreaterThan(2);
  });

  it('une construction qui échoue ne pose rien, libère tout et ne recommence pas sans fin', async () => {
    const f = figure();
    const s = slicer();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const disposed = vi.spyOn(THREE.Texture.prototype, 'dispose');
    const sleeve = vi.spyOn(SUIT_ART['tri-france'], 'sleeve').mockImplementation(() => {
      throw new Error('canevas perdu');
    });
    const from = made.length;
    new ChestLogo(f, new RegionMaterial(), suit, prepared, s.slice);
    const badges = prints(f).length;
    await s.finish();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(s.slice).toHaveBeenCalledTimes(1);
    expect(prints(f)).toHaveLength(badges);
    // Le canevas de la manche n'a pas eu de texture : les autres sont libérées.
    expect(kept(from, disposed)).toHaveLength(1);
    for (const spy of [warn, disposed, sleeve]) spy.mockRestore();
  });
});

describe('ChestLogo : plusieurs amis arrivent ensemble', () => {
  beforeAll(() => preloadLogo('tri-france'));

  it('une seule étape de construction par image, et toutes les combinaisons finissent par paraître', async () => {
    const frames: (() => void)[] = [];
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => frames.push(f));
    let now = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => (now += 10));
    const figures = [figure(), figure()];
    for (const f of figures) new ChestLogo(f, new RegionMaterial(), suit, prepared);
    let played = 0;
    while (figures.some((f) => visible(f).length === 0)) {
      const before = canvases;
      for (const f of frames.splice(0)) f();
      await new Promise((r) => setTimeout(r));
      expect(canvases - before).toBeLessThanOrEqual(1);
      expect(++played).toBeLessThan(200);
    }
    clock.mockRestore();
  });
});
