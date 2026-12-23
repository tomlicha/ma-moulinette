import * as THREE from 'three/webgpu';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { RegionMaterial } from '../core/region-material';
import { ChestLogo, preloadLogo } from './chest-logo';
import { SuitPrint } from './suit-print';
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
