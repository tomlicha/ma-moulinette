import { describe, expect, it } from 'vitest';
import { calendarDays, invitable, joinedToday, signEvent, type PlannedSession } from './calendar';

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

describe('le rendez-vous de l’enseigne', () => {
  const now = at(23, 12);
  const dated = (id: string, startAt: number, over: object = {}) => ({ ...event(id, startAt), friend: false, ...over });

  it('ne retient ni l’inconnu, ni l’annulé, ni le fini', () => {
    const events = [dated('inconnu', at(24, 9)), dated('annule', at(24, 10), { joined: true, cancelled: true }), dated('fini', at(23, 9), { friend: true })];
    expect(signEvent(events, now)).toBeUndefined();
  });

  it('prend le plus proche, inscrit ou d’un ami', () => {
    expect(signEvent([dated('loin', at(26, 9), { joined: true }), dated('ami', at(24, 9), { friend: true })], now)).toMatchObject({ event: { id: 'ami' }, open: false });
    expect(signEvent([dated('ami', at(26, 9), { friend: true }), dated('moi', at(24, 9), { joined: true })], now)).toMatchObject({ event: { id: 'moi' } });
  });

  it('une salle ouverte où je suis inscrit passe devant', () => {
    const events = [dated('ami', at(23, 12, 5), { friend: true }), dated('moi', at(23, 12, 8), { joined: true })];
    expect(signEvent(events, now)).toMatchObject({ event: { id: 'moi' }, open: true });
  });

  it('un rendez-vous d’ami déjà parti ne cache pas le prochain', () => {
    const gone = dated('parti', at(23, 11), { friend: true, durationS: 7200 });
    expect(signEvent([gone, dated('moi', at(23, 12, 30), { joined: true })], now)).toMatchObject({ event: { id: 'moi' } });
    expect(signEvent([gone, dated('ami', at(24, 9), { friend: true })], now)).toMatchObject({ event: { id: 'ami' } });
    // Rien d'autre à annoncer : il reste sur l'enseigne tant qu'il dure.
    expect(signEvent([gone], now)).toMatchObject({ event: { id: 'parti' }, open: false });
  });

  it('la salle ouverte d’un ami sans moi reste un rendez-vous ordinaire', () => {
    expect(signEvent([dated('ami', at(23, 12, 5), { friend: true })], now)).toMatchObject({ event: { id: 'ami' }, open: false });
  });
});

describe('les invitations', () => {
  const now = at(23, 12);
  const invite = (id: string, startAt: number, over: { mine?: boolean; joined?: boolean; cancelled?: boolean; visibility?: 'all' | 'friends'; invitedBy?: string } = {}) => ({
    ...{ id, startAt, durationS: 3600, joined: false, cancelled: false, friend: false, mine: false, visibility: 'all' as 'all' | 'friends' },
    ...over,
  });

  it('l’enseigne retient une invitation d’un coureur que je n’ai pas ajouté', () => {
    expect(signEvent([invite('invite', at(24, 9), { invitedBy: 'Marc' })], now)).toMatchObject({ event: { id: 'invite' }, open: false });
  });

  it.each([
    ['d’un ami, sans moi', invite('autre', at(24, 9))],
    ['où je suis inscrit, un autre jour', invite('autre', at(24, 9), { joined: true })],
  ])('une invitation sans réponse passe devant un rendez-vous plus proche %s', (_, other) => {
    const events = [{ ...other, friend: true }, invite('invite', at(25, 9), { invitedBy: 'Marc' })];
    expect(signEvent(events, now)).toMatchObject({ event: { id: 'invite' } });
  });

  it('un rendez-vous refusé quitte l’enseigne, même créé par un ami', () => {
    const events = [{ ...invite('refuse', at(24, 9)), friend: true, declined: true }, invite('moi', at(25, 9), { joined: true })];
    expect(signEvent(events, now)).toMatchObject({ event: { id: 'moi' } });
    expect(signEvent(events.slice(0, 1), now)).toBeUndefined();
  });

  it('mon rendez-vous du jour reste devant une invitation', () => {
    const events = [invite('ce-soir', at(23, 19), { joined: true }), invite('invite', at(23, 18), { invitedBy: 'Marc' })];
    expect(signEvent(events, now)).toMatchObject({ event: { id: 'ce-soir' } });
  });

  it('on invite à ses rendez-vous et aux publics rejoints, pas fini ni annulé, le plus proche d’abord', () => {
    const events = [
      invite('public', at(26, 9), { joined: true }),
      invite('mien', at(24, 9), { mine: true, joined: true, visibility: 'friends' }),
      invite('entre-amis', at(24, 9), { joined: true, visibility: 'friends' }),
      invite('pas-rejoint', at(24, 9)),
      invite('annule', at(24, 9), { mine: true, joined: true, cancelled: true }),
      invite('fini', at(23, 9), { mine: true, joined: true }),
    ];
    expect(invitable(events, now).map((e) => e.id)).toEqual(['mien', 'public']);
  });
});
