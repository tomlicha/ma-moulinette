import { describe, expect, it } from 'vitest';
import type { GroupEvent } from '../../infra/net/events-protocol';
import { sharePoster } from './poster-model';

const event = (startAt: number): GroupEvent => ({
  id: 'a', name: 'Tom L.', mine: true, workout: { name: 'Seuil 2 × 20', steps: [], messages: [], warnings: [] }, courseId: 'col', startAt,
  durationS: 3600, visibility: 'all', cancelled: false, joined: true, riders: ['Tom L.'], friend: false, asked: [], going: [],
});

describe('les mots de l’image à partager', () => {
  it('la date entière, l’heure, le parcours, la durée et qui organise', () => {
    expect(sharePoster(event(new Date(2027, 0, 2, 9, 30).getTime()), 'Col des Érables')).toEqual({
      title: 'Seuil 2 × 20',
      when: 'Samedi 2 janvier · 09:30',
      details: { info: 'Col des Érables · 1 h 00', by: 'Organisée par Tom L.' },
      fileName: 'ma-moulinette-2027-01-02.png',
    });
  });

  it('le premier du mois s’écrit « 1er »', () => {
    expect(sharePoster(event(new Date(2027, 0, 1, 18, 0).getTime()), 'Col').when).toBe('Vendredi 1er janvier · 18:00');
  });

  it('« 1er » reste français : une page anglaise écrit la date à sa façon', () => {
    globalThis.__mmLang = { lang: 'en', dict: {} };
    try {
      const when = sharePoster(event(new Date(2027, 0, 1, 18, 0).getTime()), 'Col').when;
      expect(when).toContain('1 January');
      expect(when).not.toContain('1er');
    } finally {
      globalThis.__mmLang = undefined;
    }
  });
});
