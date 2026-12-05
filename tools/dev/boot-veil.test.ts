import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bootVeil } from './boot-veil.ts';

describe('avant que l’application soit prête', () => {
  it('aucun écran n’est montré : le routeur choisit', () => {
    const views = readFileSync('index.html', 'utf8').match(/<section data-view="[^"]+"[^>]*>/g)!;
    expect(views).toHaveLength(4);
    expect(views.filter((v) => !/\shidden[\s>]/.test(v))).toEqual([]);
  });

  it('en développement, la page reste voilée jusqu’à ce que main.ts ait posé ses styles et choisi l’écran', () => {
    const plugin = bootVeil();
    expect(plugin.apply).toBe('serve');
    const tags = (plugin.transformIndexHtml as () => { children: string; injectTo: string }[])();
    expect(tags.map((t) => t.injectTo)).toEqual(['head', 'body']);
    expect(tags[0]!.children).toContain('visibility:hidden');
    expect(tags[1]!.children).toContain('remove()');
    expect(tags[1]!.children).not.toContain('import'); // importer main.ts l'exécuterait deux fois
  });
});
