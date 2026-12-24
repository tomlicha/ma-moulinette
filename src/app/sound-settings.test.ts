import { describe, expect, it } from 'vitest';
import { DEFAULT_VOLUME, SoundSettings } from './sound-settings';

const memory = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

describe('SoundSettings', () => {
  it('allumé à 60 % la première fois', () => {
    const s = new SoundSettings(memory());
    expect([s.on, s.volume]).toEqual([true, DEFAULT_VOLUME]);
  });

  it('retrouve ce qui a été réglé', () => {
    const store = memory();
    const s = new SoundSettings(store);
    s.on = false;
    s.volume = 0.25;
    const again = new SoundSettings(store);
    expect([again.on, again.volume]).toEqual([false, 0.25]);
  });

  it('garde un volume réglé à zéro', () => {
    expect(new SoundSettings(memory({ [SoundSettings.KEYS.volume]: '0' })).volume).toBe(0);
  });

  it.each(['', 'fort', '-1', '7', 'NaN'])('un volume illisible (%s) revient au départ', (raw) => {
    expect(new SoundSettings(memory({ [SoundSettings.KEYS.volume]: raw })).volume).toBe(DEFAULT_VOLUME);
  });

  it('un stockage bloqué n’empêche rien', () => {
    const blocked = () => {
      throw new Error('bloqué');
    };
    const s = new SoundSettings({ getItem: blocked, setItem: blocked, removeItem: blocked });
    s.volume = 0.3;
    s.on = false;
    expect([s.on, s.volume]).toEqual([false, 0.3]);
  });

  it('borne le volume et ignore un nombre absurde', () => {
    const s = new SoundSettings(memory());
    s.volume = 4;
    expect(s.volume).toBe(1);
    s.volume = Number.NaN;
    expect(s.volume).toBe(1);
  });
});
