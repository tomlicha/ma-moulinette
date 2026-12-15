import { describe, expect, it } from 'vitest';
import type { Slot } from '../progress/wardrobe/pieces';
import { fitGestureOf } from './fit';

describe('le geste d’une pièce essayée', () => {
  it.each([
    ['jersey', 'torso'],
    ['shorts', 'torso'],
    ['helmet', 'head'],
    ['glasses', 'eyes'],
    ['lens', 'eyes'],
    ['shoe', 'feet'],
    ['sock', 'feet'],
    ['glove', 'hands'],
    ['frame', null],
    ['tape', null],
    ['saddle', null],
    ['tyre', null],
  ])('%s → %s', (slot, gesture) => expect(fitGestureOf(slot as Slot)).toBe(gesture));
});
