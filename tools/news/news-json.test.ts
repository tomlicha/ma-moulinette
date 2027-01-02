import { describe, expect, it } from 'vitest';
import { readCatalog, withTranslations } from './news-json';

describe('readCatalog', () => {
  it('rend chaque entrée du catalogue avec son id, triées', async () => {
    const entries = await readCatalog();
    const ids = entries.map((e) => e.id as string);
    expect(ids).toContain('2026-12-02-invitation-mise-a-jour');
    expect(ids).toEqual([...ids].sort());
    expect(entries.every((e) => typeof e.title === 'string' && typeof e.text === 'string')).toBe(true);
  });
});

describe('withTranslations', () => {
  const entries = [{ id: 'a', title: 'Un titre', text: 'Un texte' }, { id: 'b', title: 'Vieux titre', text: 'Vieux texte' }];

  it('joint à chaque entrée traduite son titre et son texte dans chaque langue, pour la page d’avant la mise à jour', () => {
    const out = withTranslations(entries, { en: { 'Un titre': 'A title', 'Un texte': 'A text' }, de: { 'Un titre': 'Ein Titel' } });
    expect(out[0]).toEqual({ ...entries[0], i18n: { en: { title: 'A title', text: 'A text' } } });
    expect(out[1]).toEqual(entries[1]);
  });
});
