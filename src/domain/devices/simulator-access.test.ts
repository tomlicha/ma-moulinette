import { describe, expect, it } from 'vitest';
import { keepsSimulator } from './simulator-access';

describe('keepsSimulator', () => {
  it('seul un compte de développement garde le trainer simulé en ligne', () => {
    expect(keepsSimulator({ dev: true })).toBe(true);
    expect(keepsSimulator({ dev: false })).toBe(false);
    expect(keepsSimulator({})).toBe(false);
    expect(keepsSimulator(undefined)).toBe(false);
  });
});
