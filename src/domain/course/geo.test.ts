import { describe, expect, it } from 'vitest';
import { GARAGE_GEO, geoAt } from './geo';

describe('geoAt', () => {
  it('pose le garage (origine du monde) sur le mont sous-marin Atlantis', () => {
    expect(geoAt(0, 0)).toEqual(GARAGE_GEO);
    expect(GARAGE_GEO.latitudeDeg).toBeCloseTo(34.083333, 6);
    expect(GARAGE_GEO.longitudeDeg).toBeCloseTo(-30.25, 6);
  });

  it('un kilomètre vers l’est : la longitude monte, la latitude ne bouge pas', () => {
    const p = geoAt(1000, 0);
    expect(p.latitudeDeg).toBe(GARAGE_GEO.latitudeDeg);
    expect(p.longitudeDeg - GARAGE_GEO.longitudeDeg).toBeCloseTo(0.010836, 5);
  });

  it('un kilomètre vers le nord (z négatif) : la latitude monte', () => {
    const p = geoAt(0, -1000);
    expect(p.longitudeDeg).toBe(GARAGE_GEO.longitudeDeg);
    expect(p.latitudeDeg - GARAGE_GEO.latitudeDeg).toBeCloseTo(0.009016, 5);
  });

  it('à 30 km du garage, la distance à vol d’oiseau reste juste à 0,5 % près', () => {
    const p = geoAt(30_000, 0);
    const rad = Math.PI / 180;
    const half = (a: number, b: number) => Math.sin(((b - a) * rad) / 2) ** 2;
    const h =
      half(GARAGE_GEO.latitudeDeg, p.latitudeDeg) +
      Math.cos(GARAGE_GEO.latitudeDeg * rad) * Math.cos(p.latitudeDeg * rad) * half(GARAGE_GEO.longitudeDeg, p.longitudeDeg);
    const metres = 2 * 6_371_000 * Math.asin(Math.sqrt(h));
    expect(Math.abs(metres - 30_000)).toBeLessThan(150);
  });
});
