import { afterEach, describe, expect, it } from 'vitest';
import { decimalMark, language, locale, ordinal, tr, trn } from './tr';

const english = (dict: Record<string, string>) => (globalThis.__mmLang = { lang: 'en', dict });
afterEach(() => (globalThis.__mmLang = undefined));

describe('tr', () => {
  it('sans dictionnaire (pages françaises) : le texte tel quel, ses valeurs remplacées', () => {
    expect(language()).toBe('fr');
    expect(tr('Brancher')).toBe('Brancher');
    expect(tr('Vitesse {n} sur {total}', { n: 3, total: 24 })).toBe('Vitesse 3 sur 24');
  });

  it('avec un dictionnaire : la traduction, valeurs comprises ; un texte absent reste en français', () => {
    english({ 'Vitesse {n} sur {total}': 'Gear {n} of {total}' });
    expect(tr('Vitesse {n} sur {total}', { n: 3, total: 24 })).toBe('Gear 3 of 24');
    expect(tr('Brancher')).toBe('Brancher');
  });

  it('un contexte après « | » sépare deux sens d’un même mot : il ne s’affiche jamais', () => {
    expect(tr('Modèle|vestiaire')).toBe('Modèle');
    english({ Modèle: 'Template', 'Modèle|vestiaire': 'Model' });
    expect([tr('Modèle'), tr('Modèle|vestiaire')]).toEqual(['Template', 'Model']);
  });

  it('une valeur non donnée laisse son nom visible plutôt qu’« undefined »', () => {
    expect(tr('{n} km', {})).toBe('{n} km');
  });
});

describe('trn', () => {
  it('pluriel français : 0 et 1 au singulier', () => {
    expect([0, 1, 2].map((n) => trn(n, '{n} sortie', '{n} sorties'))).toEqual(['0 sortie', '1 sortie', '2 sorties']);
  });

  it('pluriel anglais : seul 1 au singulier', () => {
    english({ '{n} sortie': '{n} ride', '{n} sorties': '{n} rides' });
    expect([0, 1, 2].map((n) => trn(n, '{n} sortie', '{n} sorties'))).toEqual(['0 rides', '1 ride', '2 rides']);
  });
});

describe('formats', () => {
  it('français : fr-FR et la virgule ; anglais : en-GB et le point ; allemand : la virgule', () => {
    expect([locale(), decimalMark('2.50')]).toEqual(['fr-FR', '2,50']);
    english({});
    expect([locale(), decimalMark('2.50')]).toEqual(['en-GB', '2.50']);
    globalThis.__mmLang = { lang: 'de', dict: {} };
    expect([locale(), decimalMark('2.50')]).toEqual(['de-DE', '2,50']);
  });
});

describe('ordinal', () => {
  it('français : 1er, puis 2e ; anglais : 1st, 2nd, 3rd, 4th, 11th, 21st ; allemand : 2. ; espagnol : 2.º', () => {
    expect([1, 2].map(ordinal)).toEqual(['1er', '2e']);
    english({});
    expect([1, 2, 3, 4, 11, 21].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '21st']);
    globalThis.__mmLang = { lang: 'de', dict: {} };
    expect(ordinal(2)).toBe('2.');
    globalThis.__mmLang = { lang: 'es', dict: {} };
    expect(ordinal(2)).toBe('2.º');
  });
});
