import { describe, expect, it, vi } from 'vitest';
import type { GroupEvent } from '../infra/net/events-protocol';
import type { EventsResult } from '../infra/net/events';
import { EventsBook } from './events-book';

const event = (over: Partial<GroupEvent> = {}) => ({ id: 'ev1', joined: false, cancelled: false, startAt: 0, durationS: 60, ...over }) as GroupEvent;
const ok = (...events: GroupEvent[]): EventsResult => ({ ok: true, events });

function setup(answer: EventsResult = ok(event())) {
  const api = { list: vi.fn(async () => answer), change: vi.fn(async (): Promise<EventsResult> => answer) };
  const book = new EventsBook(api);
  const changed = vi.fn();
  book.on('changed', changed);
  return { api, book, changed };
}

describe('mes rendez-vous', () => {
  it('relit la liste et le dit', async () => {
    const { book, changed } = setup();
    expect(book.status).toBe('unknown');
    await book.load();
    expect(book.events.map((e) => e.id)).toEqual(['ev1']);
    expect(book.status).toBe('ok');
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('sans compte : aucun rendez-vous', async () => {
    const { api, book } = setup();
    await book.load();
    api.list.mockResolvedValue({ ok: false, reason: 'signed-out' });
    await book.load();
    expect(book.events).toEqual([]);
    expect(book.status).toBe('signed-out');
  });

  it('serveur injoignable : garde ce qu’on avait, sans erreur', async () => {
    const { api, book } = setup();
    await book.load();
    api.list.mockResolvedValue({ ok: false, reason: 'unavailable' });
    await book.load();
    expect(book.events).toHaveLength(1);
    expect(book.status).toBe('unavailable');
  });

  it('réseau coupé après une liste lue : on peut encore programmer', async () => {
    const { api, book } = setup();
    await book.load();
    expect(book.canPlan).toBe(true);
    api.list.mockResolvedValue({ ok: false, reason: 'unavailable' });
    api.change.mockResolvedValue({ ok: false, reason: 'unavailable' });
    await book.change({ join: 'ev1' });
    expect(book.canPlan).toBe(true);
  });

  it('jamais lue, sans compte ou sans nom : rien à programmer', async () => {
    const { api, book } = setup({ ok: false, reason: 'unavailable' });
    await book.load();
    expect(book.canPlan).toBe(false);
    for (const reason of ['signed-out', 'name'] as const) {
      api.list.mockResolvedValue(ok(event()));
      await book.load();
      api.list.mockResolvedValue({ ok: false, reason });
      await book.load();
      expect(book.canPlan).toBe(false);
      api.list.mockResolvedValue({ ok: false, reason: 'unavailable' });
      await book.load();
      expect(book.canPlan).toBe(false);
    }
  });

  it('s’inscrire prend la liste rendue ; un refus la relit et dit pourquoi', async () => {
    const { api, book } = setup(ok(event({ joined: true })));
    expect(await book.change({ join: 'ev1' })).toEqual({ ok: true });
    expect(book.events[0]!.joined).toBe(true);
    api.change.mockResolvedValue({ ok: false, reason: 'full' });
    expect(await book.change({ join: 'ev1' })).toEqual({ ok: false, reason: 'full' });
    expect(api.list).toHaveBeenCalledTimes(1);
  });
});
