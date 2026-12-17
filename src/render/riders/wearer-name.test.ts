import { describe, expect, it, vi } from 'vitest';
import { wearerName } from './wearer-name';

describe('wearerName', () => {
  it('garde le nom sans espaces autour et prévient ceux qui le suivent, une fois par changement', () => {
    const seen = vi.fn();
    const stop = wearerName.subscribe(seen);
    wearerName.set('  Tom ');
    wearerName.set('Tom');
    expect(wearerName.get()).toBe('Tom');
    expect(seen).toHaveBeenCalledTimes(1);
    stop();
    wearerName.set('');
    expect(seen).toHaveBeenCalledTimes(1);
    expect(wearerName.get()).toBe('');
  });
});
