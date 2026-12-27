import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string): string => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');
const count = (text: string, pattern: RegExp): number => text.match(pattern)?.length ?? 0;

describe('logo « Ma Moulinette »', () => {
  const html = read('index.html');

  it('a le « m » à deux arches et le nom dans chaque barre du haut', () => {
    const brands = count(html, /class="home-brand"/g);
    expect(brands).toBeGreaterThan(0);
    expect(count(html, /class="logo-mark"/g)).toBe(brands);
    expect(count(html, /<use href="#logo-nom-trace"/g)).toBe(brands);
    expect(count(html, /class="logo-arche1"/g)).toBe(brands);
    expect(count(html, /class="logo-arche2"/g)).toBe(brands);
  });

  it('ne dessine le nom qu’une fois, en tracés', () => {
    expect(count(html, /<g id="logo-nom-trace"/g)).toBe(1);
  });

  it('ne laisse rien du plateau', () => {
    for (const file of ['index.html', 'src/ui/home/home.css', 'src/ui/editor/seances.css']) {
      expect(read(file), file).not.toMatch(/logo-(o|la|word|teeth|ring|spokes)\b/);
    }
  });

  it('donne le même « m » à l’onglet et à l’application installée', () => {
    const arche = /M18 74V45C18 22 50 22 50 45V74/;
    expect(read('public/favicon.svg')).toMatch(arche);
    expect(read('public/icon.svg')).toMatch(arche);
    const manifest = JSON.parse(read('public/manifest.webmanifest')) as { icons: { src: string }[] };
    expect(manifest.icons.map((i) => i.src)).toContain('/icon.svg');
  });
});
