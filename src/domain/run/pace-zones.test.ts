import { describe, expect, it } from 'vitest';
import { paceRangeText, paceZoneRanges } from './pace-zones';

describe('paceRangeText', () => {
  const ranges = paceZoneRanges(300);
  it('la première zone n’a qu’une borne rapide', () => expect(paceRangeText(ranges[0]!)).toBe('plus lent que 6:24'));
  it('une zone du milieu, de la plus lente à la plus rapide', () => expect(paceRangeText(ranges[1]!)).toBe('6:24 – 5:40'));
  it('la dernière n’a qu’une borne lente', () => expect(paceRangeText(ranges[5]!)).toBe('4:32 et plus vite'));
});
