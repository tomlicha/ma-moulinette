import { describe, expect, it } from 'vitest';
import type { WhatsNewEntry } from './entries';
import { incomingNews } from './incoming';

const entry = (id: string, more: Partial<WhatsNewEntry> = {}): WhatsNewEntry => ({ id, kind: 'new', title: id, text: 'Texte', icon: 'map', ...more });
const NOW = Date.UTC(2026, 11, 4);
const known = [entry('2026-12-01-a'), entry('2026-12-03-m')];

describe('incomingNews', () => {
  it('annonce les entrées inconnues de cette version, même rangées avant le repère du même jour', () => {
    const news = incomingNews([...known, entry('2026-12-03-b')], known, '2026-12-03-m', NOW);
    expect(news?.shown.map((e) => e.id)).toEqual(['2026-12-03-b']);
    expect(news?.newestId).toBe('2026-12-03-m');
  });

  it('ajoute celles que cette version connaît mais n’a pas encore présentées', () => {
    const news = incomingNews([...known, entry('2026-12-04-z')], known, '2026-12-01-a', NOW);
    expect(news?.shown.map((e) => e.id)).toEqual(['2026-12-04-z', '2026-12-03-m']);
  });

  it('en détaille trois, la vedette d’abord, et compte toutes les autres', () => {
    const published = ['b', 'c', 'd', 'e'].map((n) => entry(`2026-12-04-${n}`, { featured: n === 'c' }));
    const news = incomingNews(published, [], undefined, NOW);
    expect(news?.shown.map((e) => e.id)).toEqual(['2026-12-04-c', '2026-12-04-e', '2026-12-04-d']);
    expect(news?.total).toBe(4);
    expect(news?.newestId).toBe('2026-12-04-e');
  });

  it('ne dit rien sans nouveauté, ni sur un catalogue illisible', () => {
    expect(incomingNews(known, known, '2026-12-03-m', NOW)).toBeUndefined();
    expect(incomingNews('<!doctype html>', known, undefined, NOW)).toBeUndefined();
    expect(incomingNews([null, { id: '2026-12-04-x' }], known, undefined, NOW)).toBeUndefined();
  });

  it('oublie ce qui a plus de 60 jours', () => {
    expect(incomingNews([entry('2026-09-01-vieux')], [], undefined, NOW)).toBeUndefined();
  });
});
