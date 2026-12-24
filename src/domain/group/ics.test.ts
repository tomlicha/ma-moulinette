import { describe, expect, it } from 'vitest';
import { icsOf } from './ics';

const file = icsOf({
  id: 'ev1',
  title: 'Sweet spot; 2×20, avec Léa',
  location: 'Col des Érables',
  startAt: Date.UTC(2026, 11, 26, 15, 0),
  durationS: 3600,
  now: Date.UTC(2026, 11, 23, 12, 0),
});

describe('fichier d’agenda (.ics)', () => {
  it('décrit un événement en UTC, avec son début et sa fin', () => {
    expect(file).toContain('DTSTART:20261226T150000Z\r\n');
    expect(file).toContain('DTEND:20261226T160000Z\r\n');
    expect(file).toContain('DTSTAMP:20261223T120000Z\r\n');
    expect(file).toContain('UID:ev1@ma-moulinette\r\n');
    expect(file.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(file.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });

  it('échappe les virgules et les points-virgules, et rappelle 15 min avant', () => {
    expect(file).toContain('SUMMARY:Sweet spot\\; 2×20\\, avec Léa\r\n');
    expect(file).toContain('TRIGGER:-PT15M\r\n');
  });
});
