import { describe, expect, it } from 'vitest';
import { FootpodCalibration } from './footpod-calibration';

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

describe('FootpodCalibration', () => {
  it('garde un facteur par capteur, d’une session à l’autre', () => {
    const store = memory();
    new FootpodCalibration(store).set('Stryd', 1.06);
    const again = new FootpodCalibration(store);
    expect(again.of('Stryd')).toBe(1.06);
    expect(again.of('RunPod')).toBe(1);
    expect(again.of(undefined)).toBe(1);
    again.set('Stryd', 1);
    expect(new FootpodCalibration(store).of('Stryd')).toBe(1);
  });

  it('écarte un facteur invraisemblable, saisi ou relu', () => {
    const store = memory();
    store.setItem('mamoulinette.footpodCalibration', '{"Stryd":3,"RunPod":"x"}');
    const c = new FootpodCalibration(store);
    expect(c.of('Stryd')).toBe(1);
    c.set('Stryd', 1.5);
    expect(c.of('Stryd')).toBe(1);
  });

  it('un stockage bloqué n’est pas une erreur', () => {
    const blocked = () => {
      throw new Error('bloqué');
    };
    const c = new FootpodCalibration({ getItem: blocked, setItem: blocked, removeItem: blocked });
    c.set('Stryd', 1.05);
    expect(c.of('Stryd')).toBe(1.05);
  });
});
