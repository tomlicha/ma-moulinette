import { describe, expect, it } from 'vitest';
import { eventActions, rideGestures, type RideLike } from './ride-actions';

const at = (h: number, m = 0, day = 23) => new Date(2026, 11, day, h, m).getTime();
const event = (over: Partial<RideLike> = {}): RideLike => ({ startAt: at(18, 30), durationS: 3600, joined: false, mine: false, cancelled: false, visibility: 'all', ...over });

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
});

describe('les gestes de la barre, le principal à part', () => {
  const noon = at(12);
  it('d’un autre : s’inscrire, et « Non merci » s’il m’invite', () => {
    expect(rideGestures(event(), noon)).toEqual({ main: 'join', others: [] });
    expect(rideGestures(event({ invitedBy: 'Marc' }), noon)).toEqual({ main: 'join', others: ['decline'] });
  });

  it('d’un autre, inscrit : se désinscrire, et inviter si la sortie est ouverte à tous', () => {
    expect(rideGestures(event({ joined: true }), noon)).toEqual({ others: ['invite', 'leave'] });
    expect(rideGestures(event({ joined: true, visibility: 'friends' }), noon)).toEqual({ others: ['leave'] });
  });

  it('la mienne : son affiche d’abord, inviter et annuler à côté ; salle ouverte, entrer d’abord', () => {
    expect(rideGestures(event({ joined: true, mine: true }), noon)).toEqual({ main: 'poster', others: ['invite', 'cancel'] });
    expect(rideGestures(event({ joined: true, mine: true }), at(18, 21))).toEqual({ main: 'enter', others: ['invite', 'cancel', 'poster'] });
    expect(rideGestures(event({ joined: true, mine: true }), at(18, 40))).toEqual({ main: 'enter', others: ['invite', 'poster'] });
  });

  it('annulée ou finie : rien', () => {
    expect(rideGestures(event({ cancelled: true, joined: true, mine: true }), noon)).toEqual({ others: [] });
    expect(rideGestures(event({ joined: true, mine: true }), at(20))).toEqual({ others: [] });
  });
});
