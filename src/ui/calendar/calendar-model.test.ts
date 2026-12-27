import { describe, expect, it } from 'vitest';
import { localDay } from '../../domain/workout/plan-return';
import type { GroupEvent } from '../../infra/net/events-protocol';
import { dayLabel, defaultStart, eventActions, failureText, parseStart, ridersText, roomOpen, initials, signContent, startError, timeText, panelScreen, inviteRows, inviteMissedText, planHint } from './calendar-model';

const at = (h: number, m = 0, day = 23) => new Date(2026, 11, day, h, m).getTime();
const event = (over: Partial<GroupEvent> = {}) =>
  ({ id: 'ev1', startAt: at(18, 30), durationS: 3600, joined: false, mine: false, cancelled: false, riders: ['Léa'], ...over }) as GroupEvent;

describe('les mots du calendrier', () => {
  it('nomme les jours à partir d’aujourd’hui', () => {
    expect(dayLabel('2026-12-23', '2026-12-23')).toBe('Aujourd’hui');
    expect(dayLabel('2026-12-24', '2026-12-23')).toBe('Demain');
    expect(dayLabel('2027-01-02', '2026-12-31')).toBe('Samedi 2 janvier');
  });

  it('écrit l’heure et les inscrits', () => {
    expect(timeText(at(8, 5))).toBe('08:05');
    expect(ridersText(['Léa'])).toBe('1 inscrit');
    expect(ridersText(['Léa', 'Tom', 'Zoé'])).toBe('3 inscrits');
  });

  it('dit pourquoi un geste est refusé', () => {
    expect(failureText('full')).toBe('C’est complet : 30 inscrits.');
    expect(failureText('too_many')).toBe('Tu as déjà 10 rendez-vous à venir.');
    expect(failureText('unavailable')).toBe('Impossible de joindre le serveur : réessaie dans un instant.');
  });
});

describe('les boutons d’un rendez-vous', () => {
  const noon = at(12);
  it('avant l’ouverture : s’inscrire, se désinscrire, ou annuler le sien', () => {
    expect(eventActions(event(), noon)).toEqual(['join']);
    expect(eventActions(event({ joined: true }), noon)).toEqual(['leave']);
    expect(eventActions(event({ joined: true, mine: true }), noon)).toEqual(['cancel']);
  });

  it('salle ouverte : y entrer ; le créateur peut encore annuler avant l’heure', () => {
    expect(eventActions(event(), at(18, 21))).toEqual(['enter']);
    expect(eventActions(event({ joined: true, mine: true }), at(18, 21))).toEqual(['enter', 'cancel']);
    expect(eventActions(event({ joined: true, mine: true }), at(18, 40))).toEqual(['enter']);
  });

  it('invité : répondre oui, ou « Non merci », salle ouverte comprise ; plus après « J’y serai »', () => {
    expect(eventActions(event({ invitedBy: 'Marc' }), noon)).toEqual(['join', 'decline']);
    expect(eventActions(event({ invitedBy: 'Marc' }), at(18, 21))).toEqual(['enter', 'decline']);
    expect(eventActions(event({ invitedBy: 'Marc', joined: true }), noon)).toEqual(['leave']);
  });

  it('annulé ou fini : plus rien à faire', () => {
    expect(eventActions(event({ cancelled: true, joined: true }), noon)).toEqual([]);
    expect(eventActions(event(), at(20))).toEqual([]);
  });

  it('l’accueil signale la salle ouverte où l’on est inscrit', () => {
    const events = [event({ id: 'a' }), event({ id: 'b', joined: true })];
    expect(roomOpen(events, noon)).toBeUndefined();
    expect(roomOpen(events, at(18, 25))).toEqual({ id: 'b', text: 'Salle ouverte · 18:30' });
    expect(roomOpen([event({ joined: true, cancelled: true })], at(18, 25))).toBeUndefined();
  });
});

describe('la saisie d’un rendez-vous', () => {
  it('lit la date et l’heure dans le fuseau du coureur', () => {
    expect(parseStart('2026-12-24', '18:30')).toBe(at(18, 30, 24));
    expect(parseStart('', '18:30')).toBeUndefined();
    expect(parseStart('2026-12-24', '')).toBeUndefined();
  });

  it('refuse trop tôt ou trop loin', () => {
    const now = at(12);
    expect(startError(undefined, now)).toBe('Choisis une date et une heure.');
    expect(startError(now + 20 * 60_000, now)).toBe('Choisis une heure au moins 30 minutes à l’avance.');
    expect(startError(now + 61 * 24 * 3600_000, now)).toBe('Pas plus de 60 jours à l’avance.');
    expect(startError(now + 3600_000, now)).toBeUndefined();
  });

  it('propose le prochain quart d’heure, une heure plus tard', () => {
    expect(defaultStart(at(12, 7))).toEqual({ date: '2026-12-23', time: '13:15' });
    expect(defaultStart(at(23, 30))).toEqual({ date: '2026-12-24', time: '00:30' });
  });
});

describe('les mots de l’enseigne', () => {
  const named = (over: Partial<GroupEvent> = {}) => event({ workout: { name: 'Sweet spot' } as GroupEvent['workout'], riders: ['Léa Martin', 'tom'], ...over });

  it('sépare le jour, l’heure et la séance', () => {
    const now = at(12);
    expect(signContent(named({ startAt: at(18, 30, 24) }), false, now)).toEqual({ id: 'ev1', open: false, when: 'Demain', time: '18:30', name: 'Sweet spot', riders: ['LM', 'T'], label: 'Demain · 18:30 Sweet spot' });
    expect(signContent(named(), false, now).when).toBe('Aujourd’hui');
    expect(signContent(named({ startAt: at(18, 30, 26) }), false, now).when).toBe('Sam. 26');
  });

  it('une invitation sans réponse dit qui invite ; une fois inscrit, plus', () => {
    expect(signContent(named({ invitedBy: 'Léa' }), false, at(12)).from).toBe('Léa');
    expect(signContent(named({ invitedBy: 'Léa', joined: true }), false, at(12))).not.toHaveProperty('from');
    expect(signContent(named(), false, at(12))).not.toHaveProperty('from');
  });

  it('se lit d’une phrase, qui invite en tête', () => {
    const now = at(12);
    const tomorrow = { startAt: at(18, 30, 24) };
    expect(signContent(named({ ...tomorrow, invitedBy: 'Léa' }), false, now).label).toBe('Léa t’invite · Demain · 18:30 Sweet spot');
    expect(signContent(named(tomorrow), false, now).label).toBe('Demain · 18:30 Sweet spot');
    expect(signContent(named(), true, at(18, 25)).label).toBe('Salle ouverte · Rejoindre : Sweet spot');
  });

  it('les refus d’une invitation se disent', () => {
    expect(failureText('not_allowed')).toBe('Tu ne peux pas inviter à ce rendez-vous.');
    expect(failureText('not_friend')).toBe('Tu ne peux inviter que tes amis.');
    expect(failureText('invites_full')).toBe('Tu as déjà envoyé 30 invitations pour ce rendez-vous.');
  });

  it('salle ouverte : elle le dit', () => {
    expect(signContent(named(), true, at(18, 25))).toMatchObject({ open: true, when: 'Ouverte', time: '18:30', name: 'Sweet spot' });
  });

  it('montre les initiales de quatre inscrits, puis le reste', () => {
    expect(initials('Léa Martin')).toBe('LM');
    expect(initials('tom')).toBe('T');
    expect(initials('  ')).toBe('?');
    expect(signContent(named({ riders: ['A', 'B', 'C', 'D', 'E', 'F'] }), false, at(12)).riders).toEqual(['A', 'B', 'C', 'D', '+2']);
  });
});

describe('les écrans du panneau', () => {
  it('par la porte : les amis d’abord, les rendez-vous à part, la programmation derrière eux', () => {
    expect(panelScreen({ friends: true, listing: false, planning: false })).toEqual({ screen: 'friends', title: 'Avec les amis', back: false });
    expect(panelScreen({ friends: true, listing: true, planning: false })).toEqual({ screen: 'list', title: 'Rendez-vous', back: true });
    expect(panelScreen({ friends: true, listing: true, planning: true })).toEqual({ screen: 'form', title: 'Programmer une séance', back: true });
  });

  it('« Inviter » a son écran, et la programmation revient à lui', () => {
    const at = { friends: true, listing: false, planning: false, inviting: 'Zoé' };
    expect(panelScreen(at)).toEqual({ screen: 'invite', title: 'Inviter Zoé', back: true });
    expect(panelScreen({ ...at, planning: true })).toEqual({ screen: 'form', title: 'Programmer une séance', back: true });
  });

  it('par la pastille « Calendrier » : « À venir », sans écran des amis', () => {
    expect(panelScreen({ friends: false, listing: false, planning: false })).toEqual({ screen: 'list', title: 'À venir', back: false });
    expect(panelScreen({ friends: false, listing: false, planning: true })).toEqual({ screen: 'form', title: 'Programmer une séance', back: true });
  });
});

describe('les lignes d’« Inviter »', () => {
  const now = at(12);
  const choice = (state: 'ask' | 'asked' | 'going' | 'full') => ({ state, event: event({ id: state, startAt: at(18, 30, 24), courseId: 'col', workout: { name: 'Sweet spot' } as GroupEvent['workout'] }) });
  const rows = inviteRows([choice('ask'), choice('asked'), choice('going'), choice('full')], 'Zoé', localDay(now), () => 'Col des Érables');

  it('disent le rendez-vous, et ce qu’on peut faire pour la personne invitée', () => {
    expect(rows.map((r) => [r.id, r.label, r.disabled])).toEqual([
      ['ask', 'Inviter', false],
      ['asked', '✓ Invitation envoyée', true],
      ['going', '✓ Y sera déjà', true],
      ['full', 'Complet', true],
    ]);
    expect(rows[0]).toMatchObject({ when: 'Demain · 18:30', name: 'Sweet spot', course: 'Col des Érables', aria: 'Inviter Zoé : Sweet spot, Demain · 18:30' });
  });

  it('dit que seule l’invitation a manqué', () => {
    expect(inviteMissedText('not_friend')).toBe('Rendez-vous programmé, mais pas l’invitation : Tu ne peux inviter que tes amis.');
  });
});

describe('planHint', () => {
  it('dit comment on roulera : à l’allure du créateur, ou en balade', () => {
    expect(planHint('lib:1')).toBe('La salle ouvre 10 minutes avant. Le groupe roule à ton allure (ta FTP et ton poids d’aujourd’hui).');
    expect(planHint('balade:3600')).toBe('La salle ouvre 10 minutes avant. Chacun roule avec ses watts ; ceux de derrière sont aidés.');
  });
});
