import { describe, expect, it } from 'vitest';
import { carryOnText } from './carry-on-text';

describe('carryOnText', () => {
  it('à vélo', () => {
    expect(carryOnText('bike')).toEqual({ soon: 'Tu pédales encore\u00a0: la sortie continue', done: 'La sortie continue' });
  });

  it('en course', () => {
    expect(carryOnText('run')).toEqual({ soon: 'Tu cours encore\u00a0: la course continue', done: 'La course continue' });
  });

  it('après une séance de groupe', () => {
    const text = 'La séance de groupe est finie\u00a0: tu continues en solo';
    expect(carryOnText('group')).toEqual({ soon: text, done: text });
  });
});
