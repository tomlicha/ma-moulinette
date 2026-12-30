import { describe, expect, it, vi } from 'vitest';
import type { Visitor } from '../domain/garage/visitors';
import type { EventChange, EventsFailure } from '../infra/net/events';
import type { GroupEvent } from '../infra/net/events-protocol';
import { RideWall, type WallBook } from './ride-wall';

const NOW = new Date(2027, 0, 9, 12).getTime();
const HOUR = 3600_000;

const ride = (id: string, startAt: number, over: Partial<GroupEvent> = {}): GroupEvent => ({
  id, name: 'Léa', mine: false, workout: { name: 'x', steps: [], messages: [], warnings: [] }, courseId: 'col', startAt, durationS: 3600,
  visibility: 'all', cancelled: false, joined: false, riders: ['Léa'], friend: false, asked: [], going: [], ...over,
});

const marc: Visitor = { slot: 2, name: 'Marc', uid: 'm', friend: true, riding: true, open: true };

function setup(events: GroupEvent[] = ['a', 'b', 'c', 'd', 'e'].map((id, i) => ride(id, NOW + (i + 1) * HOUR))) {
  const state = { events, friends: [marc], said: undefined as string | undefined, answer: { ok: true } as { ok: true } | { ok: false; reason: EventsFailure } };
  const change = vi.fn(async (_c: EventChange) => state.answer);
  const book: WallBook = {
    get events() {
      return state.events;
    },
    status: 'ok',
    canPlan: true,
    change,
  };
  const cancelled = vi.fn();
  const wall = new RideWall({ book, friends: () => state.friends, doorNotice: () => state.said, now: () => NOW, cancelled });
  const changed = vi.fn();
  wall.onChange(changed);
  return { wall, state, change, cancelled, changed };
}

const ids = (rides: readonly GroupEvent[]) => rides.map((r) => r.id);

describe('le mur des sorties', () => {
  it('fermé, il montre la première page, sans choix', () => {
    const { wall } = setup();
    expect(wall.state.open).toBe(false);
    expect(ids(wall.state.rides)).toEqual(['a', 'b', 'c']);
    expect(wall.state.selected).toBeUndefined();
    expect(wall.state.friend).toBeUndefined();
  });

  it('s’ouvre sur la sortie de l’enseigne, ou sur celle qu’on a touchée', () => {
    const events = [ride('a', NOW + HOUR), ride('b', NOW + 2 * HOUR, { joined: true })];
    const { wall } = setup(events);
    wall.open();
    expect(wall.state.open).toBe(true);
    expect(wall.state.selected?.id).toBe('b');

    const other = setup();
    other.wall.open({ ride: 'e' });
    expect(other.wall.state.selected?.id).toBe('e');
    expect(ids(other.wall.state.rides)).toEqual(['d', 'e']);
    expect(other.wall.state).toMatchObject({ hasPrev: true, hasNext: false });
  });

  it('change de page et en choisit la première', () => {
    const { wall, changed } = setup();
    wall.open({ ride: 'b' });
    wall.step(1);
    expect(wall.state.selected?.id).toBe('d');
    wall.step(1);
    expect(wall.state.selected?.id).toBe('d');
    wall.step(-1);
    expect(wall.state.selected?.id).toBe('a');
    expect(changed).toHaveBeenCalled();
  });

  it('« J’y serai » part au serveur ; un refus se lit, sur cette sortie seulement', async () => {
    const { wall, state, change } = setup();
    wall.open({ ride: 'a' });
    state.answer = { ok: false, reason: 'full' };
    await wall.act('join');
    expect(change).toHaveBeenCalledWith({ join: 'a' });
    expect(wall.state.failure).toBe('full');
    wall.pick('b');
    expect(wall.state.failure).toBeUndefined();
  });

  it('annuler demande deux fois, puis prévient', async () => {
    const { wall, change, cancelled } = setup();
    wall.open({ ride: 'a' });
    await wall.act('cancel');
    expect(wall.state.confirming).toBe(true);
    expect(change).not.toHaveBeenCalled();
    await wall.act('cancel');
    expect(change).toHaveBeenCalledWith({ cancel: 'a' });
    expect(cancelled).toHaveBeenCalledWith('a');
    expect(wall.state.confirming).toBe(false);
  });

  it('la choisie retirée du carnet, une autre est choisie', () => {
    const { wall, state } = setup();
    wall.open({ ride: 'e' });
    state.events = state.events.filter((e) => e.id !== 'e');
    wall.refresh();
    expect(wall.state.selected?.id).toBe('a');
    expect(wall.state.rides.length).toBeGreaterThan(0);
  });

  it('deux « J’y serai » avant la réponse : un seul envoi', async () => {
    const { wall, change } = setup();
    wall.open({ ride: 'a' });
    await Promise.all([wall.act('join'), wall.act('join')]);
    expect(change).toHaveBeenCalledTimes(1);
  });

  it('choisir une autre sortie oublie la confirmation', async () => {
    const { wall, change } = setup();
    wall.open({ ride: 'a' });
    await wall.act('cancel');
    wall.pick('b');
    await wall.act('cancel');
    expect(wall.state.confirming).toBe(true);
    expect(change).not.toHaveBeenCalled();
  });

  it('l’ami qui s’en va laisse la place à la sortie choisie, même si un autre prend sa place', () => {
    const { wall, state } = setup();
    wall.open({ friend: 2 });
    expect(wall.state.friend?.name).toBe('Marc');
    state.friends = [{ ...marc, name: 'Zoé', uid: 'z' }];
    wall.refresh();
    expect(wall.state.friend).toBeUndefined();
    expect(wall.state.selected?.id).toBe('a');
  });

  it('le refus d’un ami ne se dit que dans sa barre, pas sur les sorties', () => {
    const { wall, state } = setup();
    wall.open({ friend: 2 });
    state.said = 'Marc n’accepte pas d’être rejoint.';
    expect(wall.state.notice).toBe('Marc n’accepte pas d’être rejoint.');
    wall.pick('b');
    expect(wall.state.notice).toBeUndefined();
  });

  it('ce qu’il a à dire reste jusqu’au prochain choix ; fermer oublie tout', () => {
    const { wall } = setup();
    wall.open({ friend: 2 });
    wall.say('La salle est pleine.');
    expect(wall.state.notice).toBe('La salle est pleine.');
    wall.pick('b');
    expect(wall.state.notice).toBeUndefined();
    expect(wall.state.friend).toBeUndefined();
    wall.say('x');
    wall.close();
    expect(wall.state).toMatchObject({ open: false, confirming: false });
    expect(wall.state.notice).toBeUndefined();
    expect(ids(wall.state.rides)).toEqual(['a', 'b', 'c']);
  });
});
