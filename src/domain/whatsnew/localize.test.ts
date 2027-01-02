import { describe, expect, it } from 'vitest';
import { PUBLISHED } from '../../shared/i18n/lang.ts';
import { WHATS_NEW, type WhatsNewEntry } from './entries.ts';
import { localizeNews } from './localize.ts';

const old: WhatsNewEntry = { id: '2026-12-01-a', kind: 'new', title: 'Ancienne', text: 'Texte.', icon: 'map' };
const both: WhatsNewEntry = {
  id: '2027-01-02-b',
  kind: 'new',
  title: 'Nouvelle',
  text: 'Texte.',
  icon: 'map',
  target: { view: 'accueil', label: 'Essayer' },
  i18n: { en: { title: 'New', text: 'Text.', target: 'Try it' } },
};

describe('nouveautés dans la langue', () => {
  it('en français, tout le catalogue, tel quel', () => {
    expect(localizeNews([old, both], 'fr')).toEqual([old, both]);
  });

  it('ailleurs, seulement les entrées écrites dans la langue, bouton compris', () => {
    const [entry, ...others] = localizeNews([old, both], 'en');
    expect(others).toEqual([]);
    expect(entry).toMatchObject({ id: '2027-01-02-b', title: 'New', text: 'Text.', target: { view: 'accueil', label: 'Try it' } });
    expect(localizeNews([old, both], 'de')).toEqual([]);
  });

  // La première entrée écrite dans les quatre langues ouvre la série : tout ce qui la suit les porte aussi (CLAUDE.md).
  it('depuis l’arrivée des langues, chaque entrée est écrite dans toutes', () => {
    const FIRST = '2027-01-02-zz-langues';
    expect(WHATS_NEW.some((e) => e.id === FIRST)).toBe(true);
    for (const entry of WHATS_NEW.filter((e) => e.id >= FIRST)) {
      for (const lang of PUBLISHED) {
        const words = entry.i18n?.[lang];
        expect(words?.title.trim(), `${entry.id} (${lang}) : titre`).toBeTruthy();
        expect(words?.text.trim(), `${entry.id} (${lang}) : texte`).toBeTruthy();
        if (entry.target) expect(words?.target?.trim(), `${entry.id} (${lang}) : bouton`).toBeTruthy();
      }
    }
  });
});
