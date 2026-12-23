import { describe, expect, it } from 'vitest';
import { barText } from './level-bar';

describe('la barre de niveau', () => {
  it('dit le niveau, le suivant, ce qui manque et la part faite', () => {
    expect(barText({ level: 4, into: 152, span: 190 })).toEqual({ from: 'Niv. 4', to: 'Niv. 5', left: '38 pts', share: 0.8 });
  });
  it('au singulier pour le dernier point', () => {
    expect(barText({ level: 4, into: 189, span: 190 }).left).toBe('1 pt');
  });
});
