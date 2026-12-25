import { describe, expect, it, vi } from 'vitest';
import { changeEvents, fetchEvents } from './events';

const reply = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status }));
const event = { id: 'ev1', name: 'Léa', mine: false, workout: { name: 'x', steps: [{ kind: 'steady', durationS: 60, target: { kind: 'ftp', from: 1, to: 1 } }], messages: [] }, courseId: 'col', startAt: 1, durationS: 60, visibility: 'all', cancelled: false, joined: false, riders: ['Léa'] };

describe('/api/events vu de la page', () => {
  it('lit la liste, et ignore un rendez-vous illisible plutôt que de tout perdre', async () => {
    const r = await fetchEvents(reply(200, { events: [event, { id: 'ev2' }] }));
    expect(r).toMatchObject({ ok: true, events: [{ id: 'ev1', riders: ['Léa'], friend: false }] });
    expect(r.ok && r.events).toHaveLength(1);
  });

  it('lit les invitations ; une réponse sans ces champs donne des listes vides', async () => {
    const read = async (over: object) => {
      const r = await fetchEvents(async () => new Response(JSON.stringify({ events: [{ ...event, ...over }] })));
      return r.ok ? r.events[0] : undefined;
    };
    expect(await read({ invitedBy: 'Marc', asked: ['u-zoe', 7], going: ['u-leo'] })).toMatchObject({ invitedBy: 'Marc', asked: ['u-zoe'], going: ['u-leo'] });
    const old = await read({});
    expect(old).toMatchObject({ asked: [], going: [] });
    expect(old).not.toHaveProperty('invitedBy');
    expect(old).not.toHaveProperty('declined');
    expect(await read({ declined: true })).toMatchObject({ declined: true });
  });

  it('dit pourquoi ça n’a pas marché', async () => {
    expect(await fetchEvents(reply(401, {}))).toEqual({ ok: false, reason: 'signed-out' });
    expect(await fetchEvents(reply(403, { error: 'name_pending' }))).toEqual({ ok: false, reason: 'name' });
    expect(await changeEvents({ join: 'ev1' }, reply(409, { error: 'full' }))).toEqual({ ok: false, reason: 'full' });
    expect(await changeEvents({ join: 'ev1' }, reply(404, { error: 'unknown_event' }))).toEqual({ ok: false, reason: 'unknown_event' });
    expect(await fetchEvents(reply(404, {}))).toEqual({ ok: false, reason: 'unavailable' });
    expect(await fetchEvents(vi.fn(async () => Promise.reject(new Error('réseau'))))).toEqual({ ok: false, reason: 'unavailable' });
  });

  it('envoie une invitation et rend les refus qui lui sont propres', async () => {
    const f = reply(403, { error: 'not_allowed' });
    expect(await changeEvents({ invite: { id: 'ev1', userId: 'u-zoe' } }, f)).toEqual({ ok: false, reason: 'not_allowed' });
    expect(f).toHaveBeenCalledWith('/api/events', expect.objectContaining({ body: '{"invite":{"id":"ev1","userId":"u-zoe"}}' }));
    for (const reason of ['not_friend', 'invites_full'] as const) expect(await changeEvents({ join: 'ev1' }, reply(409, { error: reason }))).toEqual({ ok: false, reason });
  });

  it('envoie l’en-tête anti-CSRF avec un changement', async () => {
    const f = reply(200, { events: [] });
    await changeEvents({ cancel: 'ev1' }, f);
    const [path, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(path).toBe('/api/events');
    expect(init).toMatchObject({ method: 'POST', body: '{"cancel":"ev1"}' });
    expect(Object.keys(init.headers as object)).toHaveLength(2);
  });
});
