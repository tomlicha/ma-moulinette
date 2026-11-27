import { describe, expect, it } from 'vitest';
import { keepsSimulator } from './simulator-access';

describe('keepsSimulator', () => {
  it('seulement le compte du propriétaire garde le trainer simulé en ligne', () => {
    expect(keepsSimulator('d09b3a41-f775-4530-94be-19fada514ac9')).toBe(true);
    expect(keepsSimulator('e94783bb-2f96-4166-bc59-3967bd0f2c0a')).toBe(false);
    expect(keepsSimulator(undefined)).toBe(false);
  });
});
