import { describe, expect, it } from 'vitest';
import { calendarDays, wallSummary, type PlannedSession } from './calendar';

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

describe('calendrier au mur du garage', () => {
  const now = at(23, 12);

  it('porte la date de mon prochain rendez-vous inscrit ou de ma prochaine séance, le plus proche des deux', () => {
    const events = [event('pas-moi', at(23, 18)), event('moi', at(26, 10), { joined: true })];
    expect(wallSummary(events, [session('s', '2026-12-28')], now)).toEqual({ day: '2026-12-26', today: false });
    expect(wallSummary(events, [session('s', '2026-12-24')], now)).toEqual({ day: '2026-12-24', today: false });
  });

  it('ignore ce qui est fait ou annulé, et marque aujourd’hui', () => {
    const events = [event('annule', at(23, 18), { joined: true, cancelled: true })];
    expect(wallSummary(events, [session('faite', '2026-12-23', true)], now)).toEqual({ day: undefined, today: false });
    expect(wallSummary([], [session('s', '2026-12-23')], now)).toEqual({ day: '2026-12-23', today: true });
  });
});
