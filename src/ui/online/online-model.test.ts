import { describe, expect, it } from 'vitest';
import type { GroupSummary } from '../../infra/net/group-protocol';
import { baladeLine, countdownText, createPick, durationText, finalCount, friendErrorText, groupLine, groupPill, inviteAllowed, inviteText, joinBlock, leftText, pillText, ridersTitle, riderStatus, leftNoticePlace, lobbyRule } from './online-model';

const g = (over: Partial<GroupSummary> = {}): GroupSummary => ({ id: 'g1', name: 'Séance de Léa', workoutName: 'Sweet spot', courseId: 'col', t0: 10_000, durationS: 1500, count: 3, ...over });

describe('countdownText', () => {
  it('minutes et secondes au-delà d’une minute, secondes en dessous, « maintenant » passé l’heure', () => {
    expect(countdownText(185_000)).toBe('3:05');
    expect(countdownText(60_000)).toBe('1:00');
    expect(countdownText(59_100)).toBe('1:00'); // 59,1 s arrondi à 60 s
    expect(countdownText(45_000)).toBe('45 s');
    expect(countdownText(400)).toBe('1 s');
    expect(countdownText(0)).toBe('maintenant');
    expect(countdownText(-5000)).toBe('maintenant');
  });
});

describe('durationText', () => {
  it('en minutes, puis en heures', () => {
    expect(durationText(1500)).toBe('25 min');
    expect(durationText(10)).toBe('1 min');
    expect(durationText(3900)).toBe('1 h 05');
  });
});

describe('groupLine', () => {
  it('dit le départ à venir ou le temps déjà roulé', () => {
    expect(groupLine(g(), 10_000 - 245_000, 'Col des Érables')).toBe('Sweet spot · Col des Érables · 25 min · départ dans 4:05 · 3 coureurs');
    expect(groupLine(g({ count: 1 }), 10_000 + 600_000, 'Col des Érables')).toBe('Sweet spot · Col des Érables · 25 min · en cours depuis 10 min · 1 coureur');
  });
});

describe('la liste « En ligne »', () => {
  it('dit si le coureur roule, et combien la liste ne montre pas', () => {
    expect(riderStatus({ riding: true, open: true })).toBe('en sortie');
    expect(riderStatus({ riding: true, open: false })).toBe('en sortie · amis seulement');
    expect(riderStatus({ riding: false, open: true })).toBe('en ligne');
    expect(riderStatus({ riding: true, open: true, activity: 'workout' })).toBe('En séance');
    expect(riderStatus({ riding: true, open: false, activity: 'free' })).toBe('Sortie libre · amis seulement');
    expect(riderStatus({ riding: false, open: true, activity: 'run' })).toBe('Course');
    expect(riderStatus({ riding: false, open: true, activity: 'idle' })).toBe('À l’arrêt');
    expect(ridersTitle(0, 0)).toBe('En ligne');
    expect(ridersTitle(12, 12)).toBe('En ligne · 12');
    expect(ridersTitle(30, 128)).toBe('En ligne · 30 sur 128');
  });
});

describe('la pastille et les raisons de départ', () => {
  it('compte les coureurs du groupe', () => {
    expect(groupPill(1)).toBe('Séance de groupe · 1 coureur');
    expect(groupPill(6)).toBe('Séance de groupe · 6 coureurs');
  });
  it('explique tout sauf ce que le coureur a voulu', () => {
    expect(leftText('manual', 'x')).toBe('');
    for (const r of ['self-stopped', 'offline', 'over', 'full', 'unknown', 'empty', 'invalid', 'missed', 'run', 'ended']) expect(leftText(r, 'Séance de Léa').length).toBeGreaterThan(10);
    expect(leftText('run', 'x')).toBe('Départ manqué : une course à pied était en cours.');
    expect(leftText('over', 'Séance de Léa')).toContain('Séance de Léa');
  });

describe('la ligne de la balade', () => {
  it('seul, avec le gros du groupe, aidé, devant', () => {
    expect(baladeLine(1, undefined, 0)).toBe('Balade · 1');
    expect(baladeLine(4, -20, 0)).toBe('Balade · 4 · −20 m');
    expect(baladeLine(4, -60, 0.2)).toBe('Balade · 4 · −60 m · Aide +20 %');
    expect(baladeLine(4, 60, 0)).toBe('Balade · 4 · +60 m');
  });
});

describe('friendErrorText', () => {
  it("dit pourquoi un ami n'a pas pu être ajouté", () => {
    expect(friendErrorText('too-many')).toContain('100');
    expect(friendErrorText('unknown')).toContain('plus disponible');
    expect(friendErrorText('signed-out')).toContain('Strava');
    expect(friendErrorText('unavailable')).toContain('serveur');
  });
});
});

describe('lancement de la séance de groupe', () => {
  it('pastille et décompte final', () => {
    expect(pillText(185_000, 3)).toBe('Départ 3:05 · 3 coureurs');
    expect(pillText(44_200, 1)).toBe('Départ 0:45 · 1 coureur');
    expect(finalCount(10_001)).toBeUndefined();
    expect(finalCount(10_000)).toBe(10);
    expect(finalCount(400)).toBe(1);
    expect(finalCount(0)).toBeUndefined();
  });

  it('invitation : jamais pendant une séance ni dans un groupe', () => {
    expect(inviteText('Léa')).toBe('Léa ouvre une séance');
    expect(inviteText('Léa', true)).toBe('Léa ouvre une balade');
    expect(inviteAllowed({ inGroup: false, workoutRunning: false })).toBe(true);
    expect(inviteAllowed({ inGroup: true, workoutRunning: false })).toBe(false);
    expect(inviteAllowed({ inGroup: false, workoutRunning: true })).toBe(false);
  });

  it('rejoindre un groupe : une sortie en cours ne bloque que s’il est déjà parti', () => {
    const riding = { rider: 'sortie', started: 'sortie' };
    expect(joinBlock({ t0: 1000 }, 500, riding)).toBeUndefined();
    expect(joinBlock({ t0: 1000 }, 1000, riding)).toBe('sortie');
    expect(joinBlock({ t0: 1000 }, 500, { group: 'trainer' })).toBe('trainer');
    expect(joinBlock({ t0: 1000 }, 1500, { group: 'trainer' })).toBe('trainer');
    expect(joinBlock({ t0: 1000 }, 1500, {})).toBeUndefined();
  });
});

describe('createPick', () => {
  const values = ['lib:a', 'sample:sweet-spot', 'sample:vo2'];

  it('celle de l’accueil tant qu’on n’a pas touché la liste', () => {
    expect(createPick(values, undefined, 'sample:vo2')).toBe('sample:vo2');
  });

  it('celle qu’on a prise dans la liste, même si l’accueil dit autre chose', () => {
    expect(createPick(values, 'sample:sweet-spot', 'sample:vo2')).toBe('sample:sweet-spot');
  });

  it('la première de la liste sans choix à l’accueil, ou quand le choix n’est pas dans la liste', () => {
    expect(createPick(values, undefined, '')).toBe('lib:a');
    expect(createPick(values, undefined, 'sample:course-a-pied')).toBe('lib:a');
  });

  it('retombe sur l’accueil quand la séance prise a disparu', () => {
    expect(createPick(values, 'lib:supprimee', 'sample:vo2')).toBe('sample:vo2');
  });

  it('vide quand la liste l’est', () => {
    expect(createPick([], 'lib:a', 'lib:a')).toBe('');
  });
});

describe('leftNoticePlace : on ne perd pas son groupe sans le savoir', () => {
  const home = { text: leftText('missed', ''), onRideScreen: false, panelOpen: false, busy: false };

  it('départ manqué vu de l’accueil, panneau fermé : le panneau s’ouvre', () => {
    expect(leftNoticePlace(home)).toBe('panel');
  });

  it('une sortie ou une séance en cours hors de l’écran Sortie : un message par-dessus, sans ouvrir le panneau', () => {
    expect(leftNoticePlace({ ...home, busy: true })).toBe('toast');
  });

  it('rien de plus quand le texte se voit déjà : sur la Sortie, ou dans le panneau ouvert', () => {
    expect(leftNoticePlace({ ...home, onRideScreen: true })).toBeUndefined();
    expect(leftNoticePlace({ ...home, onRideScreen: true, busy: true })).toBeUndefined();
    expect(leftNoticePlace({ ...home, panelOpen: true })).toBeUndefined();
  });

  it('parti de soi-même : rien à dire', () => {
    expect(leftNoticePlace({ ...home, text: leftText('manual', '') })).toBeUndefined();
  });
});

describe('la règle dite dans la salle d’attente', () => {
  it('en séance : qui choisit la route ; en balade : chacun ses watts', () => {
    expect(lobbyRule(false, true, 'Tom')).toBe('Tu choisis la route à chaque carrefour ; les autres suivent. Le groupe roule à l’allure de son créateur.');
    expect(lobbyRule(false, false, 'Tom')).toContain('Tom choisit');
    expect(lobbyRule(false, false, undefined)).toBe('');
    expect(lobbyRule(true, true, 'Tom')).toBe('Chacun roule avec ses watts ; ceux de derrière sont aidés.');
  });
});
