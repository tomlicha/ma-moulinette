import { describe, expect, it } from 'vitest';
import type { EffortUpload } from '../../domain/segments/upload';
import { SegmentOutbox } from './segment-outbox';

function memory() {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
}

const effort = (id: string) => ({ id, segmentId: 'sprint-canal', durationMs: 30_000, splitsMs: [30_000], avgPowerW: 300, massKg: 70 });
const accepting = (sent: EffortUpload[]) => async (efforts: EffortUpload[]) => {
  sent.push(...efforts);
  return { accepted: efforts.map((e) => ({ id: e.id, dayRank: 1, allRank: 1 })), rejected: [] };
};

describe('file d’envoi des temps', () => {
  it('hors ligne, ils restent et partent plus tard avec leur âge', async () => {
    let now = 1000;
    const store = memory();
    const box = new SegmentOutbox(store, () => now);
    box.add('u1', effort('a'));
    expect(await box.flush('u1', async () => undefined)).toBeUndefined();
    now = 61_000;
    const sent: EffortUpload[] = [];
    const out = await new SegmentOutbox(store, () => now).flush('u1', accepting(sent));
    expect(sent).toEqual([{ ...effort('a'), ageMs: 60_000 }]);
    expect(out?.accepted.map((a) => a.id)).toEqual(['a']);
    expect(await box.flush('u1', accepting(sent))).toEqual({ accepted: [], rejected: [] });
    expect(sent).toHaveLength(1);
  });

  it('les efforts d’un autre compte ne partent pas', async () => {
    const box = new SegmentOutbox(memory());
    box.add('u1', effort('a'));
    box.add('u2', effort('b'));
    const sent: EffortUpload[] = [];
    await box.flush('u2', accepting(sent));
    expect(sent.map((e) => e.id)).toEqual(['b']);
    await box.flush('u1', accepting(sent));
    expect(sent.map((e) => e.id)).toEqual(['b']);
  });

  it('envoie par paquets de 20, jette les refusés, garde 200 au plus', async () => {
    const box = new SegmentOutbox(memory());
    for (let i = 0; i < 205; i++) box.add('u1', effort(`e${i}`));
    const batches: number[] = [];
    const out = await box.flush('u1', async (efforts) => {
      batches.push(efforts.length);
      return { accepted: [], rejected: efforts.map((e) => e.id) };
    });
    expect(batches).toEqual(Array(10).fill(20));
    expect(out?.rejected[0]).toBe('e5');
  });

  it('un stockage illisible ou refusé ne casse rien', async () => {
    const store = memory();
    store.setItem('mamoulinette.segments.outbox', '{');
    const box = new SegmentOutbox(store);
    box.add('u1', effort('a'));
    const sent: EffortUpload[] = [];
    await box.flush('u1', accepting(sent));
    expect(sent.map((e) => e.id)).toEqual(['a']);
    const full = new SegmentOutbox({ ...memory(), setItem: () => { throw new Error('plein'); } });
    expect(() => full.add('u1', effort('a'))).not.toThrow();
  });
});
