import { describe, expect, it } from 'vitest';
import { DEFAULT_FINISH, REGION } from './asset-contract';
import { finishesOf } from './region-material';

const upper = (kit: Parameters<typeof finishesOf>[0]) => finishesOf(kit)[REGION.runUpper]!.color;

describe('tige de la chaussure de running', () => {
  it('prend les chaussures du vestiaire, sinon la couleur du maillot, sinon la sienne', () => {
    expect(upper({ shoe: { color: 1 }, jersey: { color: 2 } })).toBe(1);
    expect(upper({ jersey: { color: 2 } })).toBe(2);
    expect(upper({})).toBe(DEFAULT_FINISH.runUpper.color);
  });
});
