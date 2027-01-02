import { describe, expect, it } from 'vitest';
import { PAGES, pageAddress } from './pages.ts';

describe('adresses des pages', () => {
  it('à la racine en français, sous la langue ailleurs, avec un nom dans la langue', () => {
    expect(pageAddress('confidentialite', 'fr')).toBe('/confidentialite');
    expect(pageAddress('confidentialite', 'en')).toBe('/en/privacy');
    expect(pageAddress('conditions', 'de')).toBe('/de/nutzungsbedingungen');
    expect(pageAddress('home-trainers-compatibles', 'es')).toBe('/es/rodillos-compatibles');
  });

  it('aucune adresse en double dans une langue', () => {
    for (const lang of ['en', 'de', 'es'] as const) {
      const all = Object.values(PAGES).map((p) => p[lang]);
      expect(new Set(all).size).toBe(all.length);
    }
  });
});
