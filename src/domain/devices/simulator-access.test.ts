import { describe, expect, it } from 'vitest';
import { simulatorAllowed } from './simulator-access';

describe('simulatorAllowed', () => {
  it('propose le trainer simulé à tous en développement', () => {
    expect(simulatorAllowed(true, undefined)).toBe(true);
  });

  it('en ligne, seulement au compte du propriétaire', () => {
    expect(simulatorAllowed(false, 'd09b3a41-f775-4530-94be-19fada514ac9')).toBe(true);
    expect(simulatorAllowed(false, 'un-autre-compte')).toBe(false);
    expect(simulatorAllowed(false, undefined)).toBe(false);
  });
});
