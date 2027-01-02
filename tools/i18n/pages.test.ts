/** Les guides et pages légales de public/, dans toutes les langues publiées : complets, reliés entre eux, annoncés aux moteurs. */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addressOf, LANGS, PUBLISHED, type Lang } from '../../src/shared/i18n/lang.ts';
import { PAGES, pageAddress, type Page } from '../../src/shared/i18n/pages.ts';

const SITE = 'https://mamoulinette.com';
const pub = new URL('../../public/', import.meta.url);
const languages: Lang[] = ['fr', ...PUBLISHED];
const file = (page: Page, lang: Lang) => new URL(`.${pageAddress(page, lang)}.html`, pub);
const read = (page: Page, lang: Lang) => readFileSync(file(page, lang), 'utf8');
const pages = Object.keys(PAGES) as Page[];
const known = new Set(LANGS.flatMap((lang) => [addressOf(lang), ...pages.flatMap((p) => [pageAddress(p, lang), `${pageAddress(p, lang)}.html`])]));

describe.each(pages)('page « %s »', (page) => {
  it.each(languages)('en « %s » : écrite dans sa langue, avec son adresse et celles des autres', (lang) => {
    expect(existsSync(file(page, lang))).toBe(true);
    const html = read(page, lang);
    expect(html).toMatch(new RegExp(`<html lang="${lang}(-CA)?">`));
    expect(html).toContain(`<link rel="canonical" href="${SITE}${pageAddress(page, lang)}">`);
    for (const other of languages) expect(html).toContain(`<link rel="alternate" hreflang="${other}" href="${SITE}${pageAddress(page, other)}">`);
    expect(html).toContain(`<link rel="alternate" hreflang="x-default" href="${SITE}${pageAddress(page, 'fr')}">`);
  });

  it.each(languages)('en « %s » : tous ses liens internes mènent quelque part', (lang) => {
    const links = [...read(page, lang).matchAll(/<a [^>]*href="(\/[^"#?]*)/g)].map((m) => m[1]!);
    expect(links.filter((link) => !known.has(link))).toEqual([]);
  });

  it('est au plan du site dans chaque langue qui se cherche', () => {
    const sitemap = readFileSync(new URL('sitemap.xml', pub), 'utf8');
    if (page === 'conditions' || page === 'confidentialite') return;
    for (const lang of languages) expect(sitemap).toContain(`<loc>${SITE}${pageAddress(page, lang)}</loc>`);
  });
});

it('l’accueil de chaque langue est au plan du site', () => {
  const sitemap = readFileSync(new URL('sitemap.xml', pub), 'utf8');
  for (const lang of languages) expect(sitemap).toContain(`<loc>${SITE}${addressOf(lang)}</loc>`);
});

it('les pages légales disent le cookie de langue', () => {
  for (const lang of languages) expect(read('confidentialite', lang)).toContain('mm_lang');
});
