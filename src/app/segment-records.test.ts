import { describe, expect, it } from 'vitest';
import { segmentById } from '../domain/segments/catalog';
import type { EffortUpload } from '../domain/segments/upload';
import { SegmentOutbox } from '../infra/storage/segment-outbox';
import { SegmentRecords } from './segment-records';

const placed = { segment: segmentById('mur')!, startM: 100, endM: 1400 };
const finish = { type: 'finish' as const, placed, effort: { segmentId: 'mur', durationMs: 240_000, splitsMs: [240_000], avgPowerW: 250 } };
const tick = () => new Promise((r) => setTimeout(r, 0));

function setup(over: { userId?: string; counts?: boolean; online?: () => boolean } = {}) {
  const map = new Map<string, string>();
  const fetched: string[] = [];
  const sent: EffortUpload[] = [];
  const boards: string[] = [];
  const ranks: unknown[] = [];
  let uploads = 0;
  const records = new SegmentRecords({
    userId: () => ('userId' in over ? over.userId : 'u1'),
    counts: () => over.counts ?? true,
    massKg: () => 72,
    rideId: () => 'r1',
    fetch: async (ids) => {
      fetched.push(...ids);
      return { me: 'u1', boards: [{ segmentId: ids[0]!, day: [], all: [] }] };
    },
    send: async (efforts) => {
      if (over.online && !over.online()) return undefined;
      sent.push(...efforts);
      return { accepted: efforts.map((e) => ({ id: e.id, dayRank: 2, allRank: 3 })), rejected: [] };
    },
    outbox: new SegmentOutbox({ getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) }, () => 5000),
    board: (me, b) => boards.push(`${me}:${b.segmentId}`),
    ranked: (id, day, all) => ranks.push([id, day, all]),
    uploaded: () => uploads++,
    clock: () => 5000,
  });
  return { records, fetched, sent, boards, ranks, uploads: () => uploads };
}

describe('les records pendant la sortie', () => {
  it('charge le classement à l’annonce, pas une deuxième fois au départ ; sans annonce, au départ', async () => {
    const s = setup();
    s.records.events([{ type: 'announce', placed }]);
    s.records.events([{ type: 'start', placed }]);
    await tick();
    expect(s.fetched).toEqual(['mur']);
    expect(s.boards).toEqual(['u1:mur']);
    const other = setup();
    other.records.events([{ type: 'start', placed }]);
    await tick();
    expect(other.fetched).toEqual(['mur']);
  });

  it('un tour enchaîne : pas de classement demandé au départ, celui d’après l’arrivée suffit, même si rien ne part', async () => {
    for (const counts of [true, false]) {
      const s = setup({ counts });
      s.records.events([finish, { type: 'start', placed }]);
      await tick();
      expect(s.fetched).toEqual(['mur']);
    }
  });

  it('à l’arrivée, envoie le temps, rend les rangs et recharge le classement', async () => {
    const s = setup();
    s.records.events([finish]);
    await tick();
    expect(s.sent).toEqual([{ id: '5000-mur', segmentId: 'mur', rideId: 'r1', durationMs: 240_000, splitsMs: [240_000], avgPowerW: 250, massKg: 72, ageMs: 0 }]);
    expect(s.ranks).toEqual([['mur', 2, 3]]);
    expect(s.fetched).toEqual(['mur']);
    expect(s.uploads()).toBe(1);
  });

  it('un temps parti plus tard (hors ligne) se signale aussi', async () => {
    let online = false;
    const s = setup({ online: () => online });
    s.records.events([finish]);
    await tick();
    expect(s.uploads()).toBe(0);
    online = true;
    await s.records.flush();
    expect(s.uploads()).toBe(1);
    await s.records.flush(); // plus rien à envoyer : rien à signaler
    expect(s.uploads()).toBe(1);
  });

  it('visiteur : rien n’est demandé ni envoyé', async () => {
    const s = setup({ userId: undefined });
    s.records.events([{ type: 'announce', placed }, finish]);
    await s.records.flush();
    await tick();
    expect([s.fetched, s.sent]).toEqual([[], []]);
  });

  it('trainer simulé : le classement se voit, le temps ne part pas', async () => {
    const s = setup({ counts: false });
    s.records.events([{ type: 'announce', placed }, finish]);
    await tick();
    expect(s.sent).toEqual([]);
    expect(s.fetched).toContain('mur');
    expect(s.uploads()).toBe(0);
  });
});
