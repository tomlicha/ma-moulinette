import { describe, expect, it } from 'vitest';
import { blendAmbiance, COSMIC, DAY, NIGHT, SUNSET } from './ambiance';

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

describe('le fondu d’une ambiance dans une autre', () => {
  it('rend la première à 0, la seconde à 1, sans toucher ni à l’une ni à l’autre', () => {
    const before = DAY.zenith.getHex();
    const out = blendAmbiance(DAY, COSMIC, 0);
    expect([out.sunIntensity, out.hemiSky, out.zenith.getHex(), out.stars]).toEqual([DAY.sunIntensity, DAY.hemiSky, before, 0]);
    blendAmbiance(DAY, COSMIC, 1, out);
    expect([out.sunIntensity, out.hemiSky, out.zenith.getHex(), out.stars]).toEqual([COSMIC.sunIntensity, COSMIC.hemiSky, COSMIC.zenith.getHex(), 1]);
    expect(DAY.zenith.getHex()).toBe(before);
    expect(out.zenith).not.toBe(COSMIC.zenith);
  });

  it('est à mi-chemin à 0,5 et garde un soleil normalisé', () => {
    const out = blendAmbiance(DAY, COSMIC, 0.5);
    expect(out.sunIntensity).toBeCloseTo((DAY.sunIntensity + COSMIC.sunIntensity) / 2, 9);
    expect(out.fogDensity).toBeCloseTo((DAY.fogDensity + COSMIC.fogDensity) / 2, 12);
    expect(out.sunDirection.length()).toBeCloseTo(1, 9);
  });

  it('la galaxie est une nuit noire, pleine d’étoiles', () => {
    expect(COSMIC.stars).toBe(1);
    expect(COSMIC.skyRoadGlow).toBe(1);
    expect(COSMIC.sunIntensity).toBeLessThan(DAY.sunIntensity / 2);
  });
});
