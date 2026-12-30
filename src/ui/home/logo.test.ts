import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string): string => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');
const count = (text: string, pattern: RegExp): number => text.match(pattern)?.length ?? 0;
/** Les tracés du M (facettes et neige), dans l'ordre du fichier. */
const traces = (svg: string): { d: string; fill: string }[] => [...svg.matchAll(/<path d="([^"]+)" fill="(#[0-9A-F]{6})"/g)].map(([, d = '', fill = '']) => ({ d, fill }));

describe('logo « Ma Moulinette »', () => {
  const html = read('index.html');

  it('a le M des cols et le nom dans chaque barre du haut', () => {
    const brands = count(html, /class="home-brand"/g);
    expect(brands).toBeGreaterThan(0);
    expect(count(html, /<use href="#logo-m-trace"/g)).toBe(brands);
    expect(count(html, /<use href="#logo-nom-trace"/g)).toBe(brands);
  });

  it('ne dessine le M et le nom qu’une fois, en tracés', () => {
    expect(count(html, /<g id="logo-m-trace"/g)).toBe(1);
    expect(count(html, /<g id="logo-nom-trace"/g)).toBe(1);
  });

  it('donne le même M à la barre du haut, à l’onglet et à l’application installée', () => {
    const logo = html.slice(html.indexOf('<g id="logo-m-trace">'), html.indexOf('<g id="logo-nom-trace">'));
    const favicon = traces(read('public/favicon.svg'));
    expect(favicon).toHaveLength(3);
    expect(traces(logo).map((t) => t.d)).toEqual(favicon.map((t) => t.d));
    // Mêmes oranges ; seule la neige change : blanche sur le ciel de l'icône, grisée sur la pastille claire, sans fond bleu.
    expect(traces(logo).map((t) => t.fill)).toEqual([favicon[0]?.fill, favicon[1]?.fill, '#C9BFB2']);
    expect(logo).not.toContain('<rect');
    const manifest = JSON.parse(read('public/manifest.webmanifest')) as { icons: { src: string }[] };
    expect(manifest.icons.map((i) => i.src)).toContain('/favicon.svg');
  });
});
