import { describe, expect, it } from 'vitest';
import { preloadGarageModels } from './garage-preload';

describe('modèles du garage demandés d’avance', () => {
  it('les trois de la première image, comme le chargeur les redemandera, et pas celui des amis', () => {
    const links: Record<string, string>[] = [];
    const doc = { createElement: () => ({}) as Record<string, string>, head: { append: (l: Record<string, string>) => links.push(l) } };
    preloadGarageModels(doc as unknown as Document);
    expect(links.map((l) => [l.rel, l.as, l.crossOrigin])).toEqual([['preload', 'fetch', 'anonymous'], ['preload', 'fetch', 'anonymous'], ['preload', 'fetch', 'anonymous']]);
    expect(links.map((l) => /([a-z]+)[^/]*\.glb/.exec(l.href!)![1])).toEqual(['garage', 'bike', 'shoes']);
  });

  it('la cycliste : son personnage du garage, jamais les deux', () => {
    const links: Record<string, string>[] = [];
    const doc = { createElement: () => ({}) as Record<string, string>, head: { append: (l: Record<string, string>) => links.push(l) } };
    preloadGarageModels(doc as unknown as Document, 'f');
    expect(links.map((l) => /([a-z-]+?)(-[\w]{6,})?\.glb/.exec(l.href!.split('/').pop()!)![1])).toEqual(['garage-f', 'bike', 'shoes']);
  });
});
