import { describe, expect, it } from 'vitest';
import { pickVisitors, type Visitor } from './visitors';

const rider = (slot: number, over: Partial<Visitor> = {}): Visitor => ({ slot, name: `c${slot}`, friend: true, riding: false, open: true, ...over });

describe('pickVisitors', () => {
  it('seulement les amis, ceux qui roulent d’abord', () => {
    const v = pickVisitors([rider(1), rider(2, { friend: false, riding: true }), rider(3, { riding: true })]);
    expect(v.shown.map((r) => r.slot)).toEqual([3, 1]);
    expect(v.more).toBe(0);
  });

  it('trois places derrière la porte, le reste est compté', () => {
    const v = pickVisitors([1, 2, 3, 4, 5].map((n) => rider(n)));
    expect(v.shown).toHaveLength(3);
    expect(v.more).toBe(2);
  });
});
