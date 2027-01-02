import { describe, expect, it } from 'vitest';
import { WHATS_NEW, type WhatsNewEntry } from './entries.ts';
import frenchOnly from './french-only.json';
import { localizeNews } from './localize.ts';

const old: WhatsNewEntry = { id: '2026-11-17-carte-carrefour', kind: 'new', title: 'Ancienne', text: 'Texte.', icon: 'map' };
// Même jour qu'une ancienne et avant elle dans l'ordre : c'est la liste qui décide, pas la date.
const recent: WhatsNewEntry = { id: '2027-01-02-aaa', kind: 'new', title: 'New', text: 'Text.', icon: 'map' };

describe('nouveautés dans la langue', () => {
  it('en français, tout le catalogue', () => {
    expect(localizeNews([old, recent], 'fr')).toEqual([old, recent]);
  });

  it.each(['en', 'de', 'es'] as const)('en « %s », pas les entrées d’avant les langues', (lang) => {
    expect(localizeNews([old, recent], lang)).toEqual([recent]);
  });

  it('la liste des anciennes ne nomme que des entrées du catalogue', () => {
    const ids = new Set(WHATS_NEW.map((e) => e.id));
    expect(frenchOnly.filter((id) => !ids.has(id))).toEqual([]);
  });
});
