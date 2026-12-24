import { describe, expect, it } from 'vitest';
import { calendarDays, joinedToday, type PlannedSession } from './calendar';

/** Un instant à l'heure locale du coureur (le calendrier se range par jour local). */
const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).getTime();
const event = (id: string, startAt: number, over: object = {}) => ({ id, startAt, durationS: 3600, joined: false, cancelled: false, ...over });
const session = (id: string, day: string, done = false): PlannedSession => ({ id, day, name: id, sport: 'ride', done });

describe('calendrier : jours à partir d’aujourd’hui', () => {
  const now = at(23, 12);

  it('réunit mes séances (en tête du jour) et les rendez-vous, par heure', () => {
    const days = calendarDays([event('b', at(24, 19)), event('a', at(24, 18, 30))], [session('endurance', '2026-12-24')], now);
    expect(days.map((d) => d.day)).toEqual(['2026-12-24']);
    expect(days[0]!.sessions.map((s) => s.id)).toEqual(['endurance']);
    expect(days[0]!.events.map((e) => e.id)).toEqual(['a', 'b']);
  });

  it('laisse les séances en retard à l’écran Séances', () => {
    expect(calendarDays([], [session('hier', '2026-12-22')], now)).toEqual([]);
  });

  it('garde un rendez-vous commencé tant que sa séance dure, même après minuit', () => {
    expect(calendarDays([event('x', at(23, 23, 30))], [], at(24, 0, 10)).map((d) => d.day)).toEqual(['2026-12-23']);
    expect(calendarDays([event('x', at(23, 23, 30))], [], at(24, 0, 31))).toEqual([]);
  });

  it('range par jour local, un rendez-vous tard le soir reste à son jour', () => {
    expect(calendarDays([event('x', at(24, 23, 45))], [], now)[0]!.day).toBe('2026-12-24');
  });
});

describe('rendez-vous du jour (le point sur la porte du garage)', () => {
  const now = at(23, 12);

  it('vrai pour un rendez-vous où je suis inscrit, ce jour', () => {
    expect(joinedToday([event('moi', at(23, 18), { joined: true })], now)).toBe(true);
  });

  it.each([
    ['sans inscription', event('x', at(23, 18))],
    ['annulé', event('x', at(23, 18), { joined: true, cancelled: true })],
    ['demain', event('x', at(24, 18), { joined: true })],
    ['fini', event('x', at(23, 8), { joined: true })],
  ])('faux %s', (_, e) => {
    expect(joinedToday([e], now)).toBe(false);
  });
});
