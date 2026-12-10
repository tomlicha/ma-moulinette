import { describe, expect, it } from 'vitest';
import { doorTarget, outsideShown } from './garage-doorway';

describe('la porte du garage', () => {
  it('est levée au repos, baissée seulement quand le départ la retient', () => {
    expect(doorTarget('off', false)).toBe(1);
    expect(doorTarget('off', true)).toBe(1);
    expect(doorTarget('closed', true)).toBe(0);
    expect(doorTarget('open', true)).toBe(1);
  });

  it('le dehors reste tant que le rideau descend, et cède la place à la route', () => {
    expect(outsideShown('off', 1)).toBe(true);
    expect(outsideShown('closed', 0.5)).toBe(true);
    expect(outsideShown('closed', 0)).toBe(false);
    expect(outsideShown('open', 1)).toBe(false);
  });
});
