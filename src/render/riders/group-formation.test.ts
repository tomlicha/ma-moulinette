import { describe, expect, it } from 'vitest';
import type { RemoteRiderView } from '../../infra/net/world-client';
import { inFormation } from './group-formation';

const me = 1000;
const pointAt = (d: number) => ({ x: d, y: 0, z: 0, heading: 0, edgeId: 'e' });
const rider = (slot: number, d: number, groupRank?: number): RemoteRiderView => ({
  slot, name: `n${slot}`, d, point: pointAt(d), gradePct: 0, speedMs: 3, cadenceRpm: 80, powerW: 100, riding: true,
  ...(groupRank === undefined ? {} : { groupRank }),
});

describe('inFormation', () => {
  it("place un membre du groupe par rapport à ma position, quoi que dise le réseau", () => {
    const [late, early] = [-8, 5].map((off) => inFormation([rider(2, me + off, 0)], me, 6, pointAt)[0]!);
    expect(late!.point.x).toBe(early!.point.x);
    expect(late!.point.x).toBeGreaterThanOrEqual(me);
    expect(late!.point.x).toBeLessThan(me + 1);
    expect(late!.speedMs).toBe(6);
    expect(late!.cadenceRpm).toBe(80); // ses jambes restent les siennes
  });

  it('donne à chacun sa place : personne sur moi, ni derrière, ni sur un autre', () => {
    const all = inFormation([0, 1, 2, 3, 4, 5, 6].map((i) => rider(i + 2, me, i)), me, 6, pointAt);
    const spots = all.map((r) => `${r.point.x - me}/${r.sideM}`);
    expect(new Set(spots).size).toBe(7);
    for (const r of all) {
      expect(r.point.x).toBeGreaterThanOrEqual(me);
      expect(r.point.x > me + 1.8 || Math.abs(r.sideM!) >= 0.8).toBe(true);
    }
  });

  it('laisse où le réseau les montre les autres coureurs, et un membre qui n’est pas avec moi', () => {
    const riders = [rider(2, me - 5), rider(3, me - 60, 0)];
    expect(inFormation(riders, me, 6, pointAt)).toEqual(riders);
  });
});
