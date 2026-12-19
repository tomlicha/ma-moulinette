import { describe, expect, it } from 'vitest';
import { DAY, NIGHT, SUNSET } from './ambiance';

describe('les ambiances', () => {
  it('le jour : un soleil fort et une lumière du ciel plus faible, pour que les faces à l’ombre se lisent', () => {
    expect(DAY.sunIntensity).toBe(4.0);
    expect(DAY.hemiIntensity).toBe(1.3);
    expect(DAY.hemiSky).toBe(0xb8d4ff);
    expect(DAY.hemiGround).toBe(0x6a8a52);
    expect(DAY.fogDensity).toBe(0.00009);
  });

  it('le couchant prend la moitié du renforcement du jour : ses longues ombres restent colorées', () => {
    expect(SUNSET.sunIntensity).toBe(3.85);
    expect(SUNSET.hemiIntensity).toBe(1.65);
    expect(SUNSET.fogDensity).toBeCloseTo((0.00016 * 0.00009) / 0.00013, 6);
  });

  it('la nuit ne change pas', () => {
    expect(NIGHT.sunIntensity).toBe(1.05);
    expect(NIGHT.hemiIntensity).toBe(1.35);
    expect(NIGHT.fogDensity).toBe(0.00011);
  });
});
