import { describe, expect, it, vi } from 'vitest';
import type { EventChange, NewEventFields } from '../infra/net/events';
import type { GroupEvent } from '../infra/net/events-protocol';
import { MAX_REGISTERED } from '../shared/protocol/events';
import { InviteFlow, inviteState, type InviteResult } from './invite-flow';

const NOW = 1_000_000;
const ZOE = { uid: 'u-zoe', name: 'Zoé' };
const event = (id: string, over: Partial<GroupEvent> = {}) =>
  ({ id, mine: true, joined: true, cancelled: false, visibility: 'all', startAt: NOW + 3600_000, durationS: 3600, riders: ['Moi'], asked: [], going: [], ...over }) as GroupEvent;
const fields = { courseId: 'col' } as NewEventFields;

function setup(events: GroupEvent[] = [event('ev1')]) {
  const book = {
    events,
    change: vi.fn(async (c: EventChange): Promise<InviteResult> => {
      if ('create' in c) book.events = [...book.events, event('neuf')];
      return { ok: true };
    }),
  };
  return { book, flow: new InviteFlow(book) };
}

describe('inviter un ami', () => {
  it('dit ce qu’il en est d’un ami pour une sortie', () => {
    const full = Array.from({ length: MAX_REGISTERED }, (_, i) => `R${i}`);
    expect(inviteState(event('a'), 'u-zoe')).toBe('ask');
    expect(inviteState(event('b', { asked: ['u-zoe'] }), 'u-zoe')).toBe('asked');
    expect(inviteState(event('c', { going: ['u-zoe'], asked: ['u-zoe'] }), 'u-zoe')).toBe('going');
    expect(inviteState(event('d', { riders: full }), 'u-zoe')).toBe('full');
  });

  it('invite une personne donnée, sans la choisir', async () => {
    const { book, flow } = setup();
    expect(await flow.sendTo('ev1', ZOE)).toEqual({ ok: true });
    expect(book.change).toHaveBeenCalledWith({ invite: { id: 'ev1', userId: 'u-zoe' } });
    expect(flow.guest).toBeUndefined();
  });

  it('propose mes rendez-vous, avec l’état de chacun', () => {
    const full = Array.from({ length: MAX_REGISTERED }, (_, i) => `R${i}`);
    const { flow } = setup([
      event('libre'),
      event('invite', { asked: ['u-zoe'], startAt: NOW + 3600_001 }),
      event('y-sera', { going: ['u-zoe'], asked: ['u-zoe'], startAt: NOW + 3600_002 }),
      event('complet', { riders: full, startAt: NOW + 3600_003 }),
      event('autre', { mine: false, joined: false }),
    ]);
    expect(flow.choices(NOW)).toEqual([]); // personne choisie
    flow.start(ZOE);
    expect(flow.guest).toEqual(ZOE);
    expect(flow.choices(NOW).map((c) => [c.event.id, c.state])).toEqual([['libre', 'ask'], ['invite', 'asked'], ['y-sera', 'going'], ['complet', 'full']]);
  });

  it('envoie l’invitation à la personne choisie ; sans personne, rien ne part', async () => {
    const { book, flow } = setup();
    expect(await flow.send('ev1')).toEqual({ ok: true });
    expect(book.change).not.toHaveBeenCalled();
    flow.start(ZOE);
    await flow.send('ev1');
    expect(book.change).toHaveBeenCalledWith({ invite: { id: 'ev1', userId: 'u-zoe' } });
    flow.stop();
    expect(flow.guest).toBeUndefined();
  });

  it('rend le refus du serveur', async () => {
    const { book, flow } = setup();
    flow.start(ZOE);
    book.change.mockResolvedValue({ ok: false, reason: 'cancelled' });
    expect(await flow.send('ev1')).toEqual({ ok: false, reason: 'cancelled' });
  });

  it('programme puis invite au nouveau rendez-vous', async () => {
    const { book, flow } = setup();
    flow.start(ZOE);
    expect(await flow.create(fields)).toEqual({ ok: true, invited: { ok: true } });
    expect(book.change.mock.calls.map((c) => c[0])).toEqual([{ create: fields }, { invite: { id: 'neuf', userId: 'u-zoe' } }]);
  });

  it('sans personne choisie, programme seulement', async () => {
    const { book, flow } = setup();
    book.change.mockResolvedValue({ ok: true }); // aucun nouveau rendez-vous lu : rien à signaler
    expect(await flow.create(fields)).toEqual({ ok: true, invited: { ok: true } });
    expect(book.change).toHaveBeenCalledTimes(1);
  });

  it('programmation refusée : pas d’invitation', async () => {
    const { book, flow } = setup();
    flow.start(ZOE);
    book.change.mockResolvedValue({ ok: false, reason: 'too_many' });
    expect(await flow.create(fields)).toEqual({ ok: false, reason: 'too_many' });
    expect(book.change).toHaveBeenCalledTimes(1);
  });

  it('invitation refusée après la programmation : le rendez-vous est pris, et la raison dite', async () => {
    const { book, flow } = setup();
    flow.start(ZOE);
    const real = book.change.getMockImplementation()!;
    book.change.mockImplementation(async (c) => ('invite' in c ? { ok: false, reason: 'not_friend' } : real(c)));
    expect(await flow.create(fields)).toEqual({ ok: true, invited: { ok: false, reason: 'not_friend' } });
  });

  it('invite la personne choisie au départ, même si le panneau se ferme pendant l’envoi', async () => {
    const { book, flow } = setup();
    flow.start(ZOE);
    const sent = flow.create(fields);
    flow.stop();
    await sent;
    expect(book.change).toHaveBeenLastCalledWith({ invite: { id: 'neuf', userId: 'u-zoe' } });
  });
});
