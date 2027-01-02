import { describe, expect, it } from 'vitest';
import { balanceParts } from './drops-balance';
import { dropsLabel } from './progress-text';

describe('balanceParts', () => {
  it('met le nombre à part du mot, sans rien changer au texte', () => {
    for (const balance of [0, 1, 320, 1853]) {
      const p = balanceParts(balance);
      expect(p.before + p.amount + p.after).toBe(dropsLabel(balance));
    }
    expect(balanceParts(1).after).toBe(' goutte');
    expect(balanceParts(320)).toEqual({ before: '', amount: '320', after: ' gouttes' });
  });
});
