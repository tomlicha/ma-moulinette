import { describe, expect, it } from 'vitest';
import { chaseLane } from './chase-lane';

const follow = (seconds: number) => {
  let cam = -1.6;
  for (let i = 0; i < Math.round(seconds * 60); i++) cam = chaseLane(cam, -0.5, -1.6, 1 / 60);
  return cam;
};

describe('chaseLane', () => {
  it('suit le déport avec retard', () => {
    expect(follow(0.5)).toBeGreaterThan(-1.35);
    expect(follow(0.5)).toBeLessThan(-1.2);
  });

  it('ne fait que la moitié du chemin', () => expect(follow(10)).toBeCloseTo(-1.05, 2));

  it('reste en place sans déport', () => expect(chaseLane(-1.6, -1.6, -1.6, 1 / 60)).toBe(-1.6));
});
