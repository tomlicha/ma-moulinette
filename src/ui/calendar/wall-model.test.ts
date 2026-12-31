import { describe, expect, it } from 'vitest';
import type { Visitor } from '../../domain/garage/visitors';
import type { GroupEvent } from '../../infra/net/events-protocol';
import { failureText } from './calendar-model';
import { emptyBar, friendBar, guestBar, posterLabel, posterTexts, rideBar, wallSubtitle, wallSlots } from './wall-model';

const START = new Date(2027, 0, 10, 18, 30).getTime();
const NOW = new Date(2027, 0, 9, 12).getTime();

const ride = (over: Partial<GroupEvent> = {}): GroupEvent => ({
  id: 'a', name: 'Léa', mine: false, workout: { name: 'Sweet spot', steps: [], messages: [], warnings: [] }, courseId: 'col', startAt: START,
  durationS: 3000, visibility: 'all', cancelled: false, joined: true, riders: ['Léa', 'Tom Licha'], friend: true, asked: [], going: [], ...over,
});

const ctx = (now = NOW) => ({ now, courseName: 'Col des Érables', confirming: false });
const acts = (b: { buttons: { act: string }[] }) => b.buttons.map((x) => x.act);

describe('la barre d’une sortie', () => {
  it('dit la séance, qui l’organise, le parcours, la durée et les inscrits', () => {
    const b = rideBar(ride(), ctx());
    expect(b).toMatchObject({ title: 'Sweet spot', sub: 'Par Léa · Col des Érables · 50 min · 2 inscrits', riders: ['L', 'TL'] });
    expect(acts(b)).toEqual(['invite', 'leave', 'ics']);
    expect(b.buttons[1]).toMatchObject({ label: 'Je n’y serai plus', main: false });
  });

  it('la mienne : « Par toi »', () => {
    expect(rideBar(ride({ mine: true, name: 'Tom Licha' }), ctx()).sub).toBe('Par toi · Col des Érables · 50 min · 2 inscrits');
  });

  it('salle ouverte : « Entrer », avec le temps avant le départ', () => {
    expect(rideBar(ride(), ctx(START - 342_000)).buttons[0]).toEqual({ act: 'enter', label: 'Entrer', detail: 'départ dans 5:42', main: true });
    expect(rideBar(ride(), ctx(START + 60_000)).buttons[0]).toEqual({ act: 'enter', label: 'Entrer', detail: 'en cours', main: true });
  });

  it('sans trainer, « Brancher » prend la place d’« Entrer » et la raison se lit', () => {
    const b = rideBar(ride(), { ...ctx(START - 342_000), block: { text: 'Branche ton trainer pour rouler avec les autres.', plug: true } });
    expect(b.note).toBe('Branche ton trainer pour rouler avec les autres.');
    expect(b.buttons[0]).toEqual({ act: 'plug', label: 'Brancher', main: true });
    expect(acts(b)).not.toContain('enter');
  });

  it('un autre empêchement ne propose pas de brancher', () => {
    const b = rideBar(ride(), { ...ctx(START - 342_000), block: { text: 'Termine d’abord ta sortie.', plug: false } });
    expect(b.note).toBe('Termine d’abord ta sortie.');
    expect(acts(b)).not.toContain('enter');
    expect(acts(b)).not.toContain('plug');
  });

  it('la mienne : « Télécharger l’affiche » en orange ; quand « Entrer » ou « Brancher » l’est, elle passe en icône', () => {
    const mine = ride({ mine: true });
    expect(rideBar(mine, ctx()).buttons[0]).toEqual({ act: 'poster', label: 'Télécharger l’affiche', main: true });
    const open = ctx(START - 342_000);
    const icon = { act: 'poster', label: 'Télécharger l’affiche', main: false, icon: true };
    expect(rideBar(mine, open).buttons.find((x) => x.act === 'poster')).toEqual(icon);
    const blocked = rideBar(mine, { ...open, block: { text: 'Branche.', plug: true } });
    expect(blocked.buttons.find((x) => x.act === 'poster')).toEqual(icon);
    // Toute autre raison laisse la barre sans bouton orange : l'affiche n'a pas à le prendre.
    expect(rideBar(mine, { ...open, block: { text: 'Termine d’abord.', plug: false } }).buttons.find((x) => x.act === 'poster')).toEqual(icon);
    expect(rideBar(ride(), ctx()).buttons.map((x) => x.act)).not.toContain('poster');
  });

  it('une invitation : « J’y serai » en orange, et « Non merci »', () => {
    const b = rideBar(ride({ joined: false, invitedBy: 'Marc' }), ctx());
    expect(b.buttons.slice(0, 2)).toMatchObject([{ act: 'join', label: 'J’y serai', main: true }, { act: 'decline', label: 'Non merci', main: false }]);
  });

  it('annuler la mienne se confirme', () => {
    const mine = ride({ mine: true });
    expect(rideBar(mine, ctx()).buttons.find((x) => x.act === 'cancel')!.label).toBe('Annuler la sortie');
    expect(rideBar(mine, { ...ctx(), confirming: true }).buttons.find((x) => x.act === 'cancel')!.label).toBe('Confirmer l’annulation');
  });

  it('annulée : plus aucun geste, et on le dit', () => {
    const b = rideBar(ride({ cancelled: true }), ctx());
    expect(b.buttons).toEqual([]);
    expect(b.note).toBe('Ce rendez-vous est annulé.');
    expect(rideBar(ride(), ctx()).buttons.find((x) => x.act === 'ics')!.label).toBe('Ajouter à mon agenda');
  });
});

describe('la barre d’un ami', () => {
  const marc: Visitor = { slot: 0, name: 'Marc Dupont', uid: 'm', friend: true, riding: true, open: true };
  it('qui roule : « Rejoindre » ; sinon « Inviter » si je peux', () => {
    expect(friendBar(marc, true)).toMatchObject({ title: 'Marc Dupont', sub: 'en sortie', riders: ['MD'], buttons: [{ act: 'join-friend', label: 'Rejoindre', main: true }] });
    expect(friendBar({ ...marc, riding: false }, true).buttons).toEqual([{ act: 'invite-friend', label: 'Inviter', main: true }]);
    expect(friendBar({ ...marc, riding: false }, false).buttons).toEqual([]);
    const { uid: _, ...anonymous } = { ...marc, riding: false };
    expect(friendBar(anonymous, true).buttons).toEqual([]);
  });
});

describe('la barre quand il n’y a pas de sortie', () => {
  it('dit pourquoi, ou propose d’en faire une', () => {
    expect(emptyBar('signed-out', false)).toMatchObject({ title: failureText('signed-out'), buttons: [] });
    expect(emptyBar('name', false)).toMatchObject({ title: failureText('name'), buttons: [] });
    expect(emptyBar('unknown', false)).toMatchObject({ title: 'On cherche les sorties…', buttons: [] });
    expect(emptyBar('unavailable', false)).toMatchObject({ title: 'Impossible de joindre le serveur.', buttons: [] });
    for (const b of [emptyBar('ok', true), emptyBar('unavailable', true)]) {
      expect(b).toMatchObject({ title: 'Aucune sortie prévue', buttons: [{ act: 'propose', label: 'Proposer une sortie', main: true }] });
    }
  });
});

describe('les affiches', () => {
  it('portent la séance, le jour et l’heure, et une pastille', () => {
    expect(posterTexts(ride(), NOW)).toEqual({ title: 'Sweet spot', when: 'Demain · 18:30', cancelled: false });
    expect(posterTexts(ride(), START - 342_000).badge).toBe('Départ 5:42');
    expect(posterTexts(ride(), START + 60_000).badge).toBe('En cours');
    expect(posterTexts(ride({ joined: false, invitedBy: 'Marc' }), NOW).badge).toBe('Marc t’invite');
    expect(posterTexts(ride({ mine: true }), NOW).badge).toBe('Ta sortie');
    expect(posterTexts(ride({ cancelled: true, mine: true }), NOW)).toMatchObject({ cancelled: true, badge: undefined });
  });

  it('se lisent d’une traite', () => {
    expect(posterLabel(ride({ joined: false, invitedBy: 'Léa' }), new Date(2027, 0, 10, 9).getTime())).toBe('Sweet spot, Aujourd’hui 18:30, Léa t’invite');
    expect(posterLabel(ride({ cancelled: true }), NOW)).toBe('Sweet spot, Demain 18:30, annulée');
  });
});

describe('sous le titre du mur', () => {
  it('compte les amis en ligne, dans la salle seulement', () => {
    expect(wallSubtitle(true, 3)).toBe('3 amis en ligne');
    expect(wallSubtitle(true, 1)).toBe('1 ami en ligne');
    expect(wallSubtitle(true, 0)).toBe('aucun ami en ligne');
    expect(wallSubtitle(false, 3)).toBe('');
  });
});

describe('la barre quand on invite un ami vu à la porte', () => {
  const ctx2 = { now: NOW, sending: false };

  it('la sortie choisie, et « Inviter » si je peux', () => {
    const b = guestBar('Zoé', ride({ mine: true, asked: [] }), 'ask', ctx2);
    expect(b).toMatchObject({ title: 'Inviter Zoé', sub: 'Sweet spot · Demain · 18:30' });
    expect(acts(b)).toEqual(['back', 'send-invite']);
    expect(b.buttons[1]).toMatchObject({ label: 'Inviter', main: true });
    expect(b.buttons[1]!.disabled).toBeUndefined();
  });

  it('déjà fait, déjà là, complet ou en cours : le bouton le dit et ne répond plus', () => {
    const said = (state: 'asked' | 'going' | 'full') => guestBar('Zoé', ride(), state, ctx2).buttons[1];
    expect(said('asked')).toMatchObject({ label: 'Invitation envoyée', disabled: true });
    expect(said('going')).toMatchObject({ label: 'Y sera déjà', disabled: true });
    expect(said('full')).toMatchObject({ label: 'Complet', disabled: true });
    expect(guestBar('Zoé', ride(), 'ask', { ...ctx2, sending: true }).buttons[1]).toMatchObject({ label: 'Envoi…', disabled: true });
  });

  it('une sortie où je ne peux pas inviter : on le dit, et on peut en proposer une', () => {
    const b = guestBar('Zoé', ride({ joined: false }), undefined, ctx2);
    expect(b.note).toBe('Tu ne peux pas inviter à ce rendez-vous.');
    expect(acts(b)).toEqual(['back', 'propose']);
    expect(b.buttons[1]).toMatchObject({ label: 'Proposer une sortie', main: true });
  });

  it('aucune sortie : en proposer une', () => {
    const b = guestBar('Zoé', undefined, undefined, ctx2);
    expect(b.sub).toBe('Aucune sortie prévue');
    expect(acts(b)).toEqual(['back', 'propose']);
  });
});

describe('les places au mur', () => {
  it('les trois sorties de la page, puis « Proposer »', () => {
    expect(wallSlots(['a', 'b', 'c'], '+')).toEqual(['a', 'b', 'c', '+']);
    expect(wallSlots(['a'], '+')).toEqual(['a', undefined, undefined, '+']);
  });

  it('sans sortie, « Proposer » prend la première place : la seule qu’on voit partout au repos', () => {
    expect(wallSlots([], '+')).toEqual(['+']);
    expect(wallSlots([], undefined)).toEqual([undefined]);
  });
});
