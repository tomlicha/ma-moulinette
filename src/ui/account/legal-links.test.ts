/** Les pages légales à l'adresse de la langue affichée. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LEGAL } from './legal-links';

describe('liens légaux', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('en français, les pages à la racine', () => {
    expect([LEGAL.privacy, LEGAL.terms]).toEqual(['/confidentialite.html', '/conditions.html']);
  });

  it.each([
    ['en', '/en/privacy.html', '/en/terms.html'],
    ['de', '/de/datenschutz.html', '/de/nutzungsbedingungen.html'],
    ['es', '/es/privacidad.html', '/es/condiciones.html'],
  ] as const)('en « %s », les pages traduites', (lang, privacy, terms) => {
    vi.stubGlobal('__mmLang', { lang, dict: {} });
    expect([LEGAL.privacy, LEGAL.terms]).toEqual([privacy, terms]);
  });
});
