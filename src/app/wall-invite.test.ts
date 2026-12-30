import { describe, expect, it, vi } from 'vitest';
import type { EventChange } from '../infra/net/events';
import type { GroupEvent } from '../infra/net/events-protocol';
import type { FriendsResult } from '../infra/net/friends';
import { InviteFlow, type InviteResult } from './invite-flow';
import { WallInvite } from './wall-invite';

const NOW = 1_000_000;
const ZOE = { uid: 'u-zoe', name: 'Zoé' };
const event = (id: string, over: Partial<GroupEvent> = {}) =>
  ({ id, mine: true, joined: true, cancelled: false, visibility: 'all', startAt: NOW + 3600_000, durationS: 3600, riders: ['Moi'], asked: [], going: [], ...over }) as GroupEvent;
const FRIENDS = [{ id: 'u-zoe', name: 'Zoé' }, { id: 'u-marc', name: 'Marc' }];

function setup(list: FriendsResult = { ok: true, friends: FRIENDS }, answer: InviteResult = { ok: true }) {
  const book = {
    events: [event('mine', { asked: ['u-marc'] })],
    change: vi.fn(async (c: EventChange): Promise<InviteResult> => {
      if (answer.ok && 'invite' in c) book.events = book.events.map((e) => (e.id === c.invite.id ? { ...e, asked: [...e.asked, c.invite.userId] } : e));
      return answer;
    }),
  };
  const invites = new InviteFlow(book);
  const friends = vi.fn(async () => list);
  const invite = new WallInvite({ invites, book, friends, now: () => NOW });
  const changed = vi.fn();
  invite.onChange(changed);
  return { book, invites, invite, friends, changed };
}

const rows = (invite: WallInvite) => {
  const s = invite.state;
  return s.mode === 'ride' ? s.rows.map((r) => [r.name, r.state]) : s.mode;
};

describe('inviter à une sortie, au mur', () => {
  it('cherche mes amis, puis dit où en est chacun', async () => {
    const { invite } = setup();
    const opened = invite.openRide('mine');
    expect(invite.state).toMatchObject({ mode: 'ride', eventId: 'mine', status: 'loading', rows: [] });
    await opened;
    expect(invite.state).toMatchObject({ status: 'ok' });
    expect(rows(invite)).toEqual([['Zoé', 'ask'], ['Marc', 'asked']]);
  });

  it('liste injoignable : on le sait', async () => {
    const { invite } = setup({ ok: false, reason: 'unavailable' });
    await invite.openRide('mine');
    expect(invite.state).toMatchObject({ mode: 'ride', status: 'unavailable', rows: [] });
  });

  it('un toucher invite, deux n’envoient qu’une fois', async () => {
    const { invite, book } = setup();
    await invite.openRide('mine');
    const first = invite.send('u-zoe');
    expect(rows(invite)).toEqual([['Zoé', 'sending'], ['Marc', 'asked']]);
    await Promise.all([first, invite.send('u-zoe')]);
    expect(book.change).toHaveBeenCalledTimes(1);
    expect(rows(invite)).toEqual([['Zoé', 'asked'], ['Marc', 'asked']]);
  });

  it('un refus se dit, l’ami reste à inviter', async () => {
    const { invite } = setup(undefined, { ok: false, reason: 'invites_full' });
    await invite.openRide('mine');
    await invite.send('u-zoe');
    expect(invite.state).toMatchObject({ failure: 'invites_full' });
    expect(rows(invite)).toEqual([['Zoé', 'ask'], ['Marc', 'asked']]);
  });

  it('la sortie annulée ou partie : on n’invite plus', async () => {
    const { invite, book } = setup();
    await invite.openRide('mine');
    book.events = [event('mine', { cancelled: true })];
    expect(invite.state).toEqual({ mode: 'closed' });
    book.events = [];
    expect(invite.state).toEqual({ mode: 'closed' });
  });

  it('les amis arrivés après la fermeture sont ignorés', async () => {
    const { invite, changed } = setup();
    const opened = invite.openRide('mine');
    invite.close();
    changed.mockClear();
    await opened;
    expect(invite.state).toEqual({ mode: 'closed' });
    expect(changed).not.toHaveBeenCalled();
  });
});

describe('inviter un ami vu à la porte', () => {
  it('garde l’invité pendant qu’on choisit la sortie, et l’oublie à la fermeture', async () => {
    const { invite, invites, book } = setup();
    invite.openGuest(ZOE);
    expect(invite.state).toEqual({ mode: 'guest', guest: ZOE, sending: [] });
    expect(invites.guest).toEqual(ZOE);
    const sent = invite.sendGuest('mine');
    expect(invite.state).toMatchObject({ sending: ['mine'] });
    await Promise.all([sent, invite.sendGuest('mine')]);
    expect(book.change).toHaveBeenCalledTimes(1);
    expect(book.change).toHaveBeenCalledWith({ invite: { id: 'mine', userId: 'u-zoe' } });
    invite.close();
    expect(invite.state).toEqual({ mode: 'closed' });
    expect(invites.guest).toBeUndefined();
  });

  it('un refus se dit', async () => {
    const { invite } = setup(undefined, { ok: false, reason: 'not_friend' });
    invite.openGuest(ZOE);
    await invite.sendGuest('mine');
    expect(invite.state).toMatchObject({ mode: 'guest', failure: { eventId: 'mine', reason: 'not_friend' }, sending: [] });
  });

  it('invitation déjà partie : un autre toucher n’envoie plus rien', async () => {
    const { invite, book } = setup();
    invite.openGuest(ZOE);
    await invite.sendGuest('mine');
    await invite.sendGuest('mine');
    expect(book.change).toHaveBeenCalledTimes(1);
  });

  it('pendant l’envoi à une sortie, on peut inviter à une autre', async () => {
    const { invite, book } = setup();
    book.events = [event('mine'), event('autre')];
    invite.openGuest(ZOE);
    await Promise.all([invite.sendGuest('mine'), invite.sendGuest('autre')]);
    expect(book.change).toHaveBeenCalledTimes(2);
  });
});
