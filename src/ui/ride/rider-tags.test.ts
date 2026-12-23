import { describe, expect, it } from 'vitest';
import { belowPanel } from './rider-tags';

const power = { left: 320, right: 520, bottom: 122 };

describe('belowPanel', () => {
  it('descend un nom qui passerait sous le panneau de puissance', () => {
    expect(belowPanel(420, 90, power)).toBe(152);
  });
  it('ne touche pas un nom à côté du panneau, ni plus bas', () => {
    expect(belowPanel(100, 90, power)).toBe(90);
    expect(belowPanel(420, 300, power)).toBe(300);
  });
  it('sans panneau, rien ne bouge', () => {
    expect(belowPanel(420, 90, undefined)).toBe(90);
  });
});
