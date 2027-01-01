import { describe, expect, it } from 'vitest';
import { bikeBuildOf, partsOfBuild } from './bike-model';

describe('monture', () => {
  it('la monture d’une tenue : le vélo, et ses roues sauf sur le triathlon', () => {
    expect(bikeBuildOf({})).toBe('road');
    expect(bikeBuildOf({ wheels: 'deep' })).toBe('road+deep');
    expect(bikeBuildOf({ bike: 'classic' })).toBe('classic');
    expect(bikeBuildOf({ bike: 'classic', wheels: 'deep' })).toBe('classic+deep');
    expect(bikeBuildOf({ bike: 'tri', wheels: 'deep' })).toBe('tri');
  });

  it('dit de quoi elle est faite', () => {
    expect(partsOfBuild('tri')).toEqual({ bike: 'tri' });
    expect(partsOfBuild('classic+deep')).toEqual({ bike: 'classic', wheels: 'deep' });
  });
});
