import { describe, expect, it } from 'vitest';
import { facadesOf, type Facade, type FacadeSite } from './tremblant-facades';
import type { PlacedBuilding } from './real-buildings';

/** Une maison de 12 m sur 8, face `+z` (profondeur) vers une route en z = 20. */
const house: PlacedBuilding = { x: 0, z: 0, w: 12, d: 8, angle: 0, wallM: 4.5, roof: 0, flat: false };
const site = (more: Partial<FacadeSite> = {}): FacadeSite => ({
  groundAt: () => 0,
  base: -0.5,
  roadDist: (_x, z) => 20 - z,
  shop: false,
  roofHex: 0xa8382b,
  wallHex: 0xf1efe8,
  ...more,
});
const of = (list: Facade[], part: Facade['part']) => list.filter((f) => f.part === part);

describe('les façades de Mont-Tremblant', () => {
  it('perce des fenêtres sur les quatre faces, juste devant le mur, tournées vers l’extérieur', () => {
    const windows = of(facadesOf(house, site()), 'window').filter((f) => f.y < 3);
    const faces = new Set(windows.map((f) => `${Math.round(Math.sin(f.yaw))},${Math.round(Math.cos(f.yaw))}`));
    expect(faces).toEqual(new Set(['1,0', '-1,0', '0,1', '0,-1']));
    for (const f of windows) {
      const out = Math.abs(Math.sin(f.yaw)) > 0.5 ? Math.abs(f.x) - 6 : Math.abs(f.z) - 4;
      expect(out).toBeGreaterThan(0);
      expect(out).toBeLessThan(0.1);
      expect(f.y).toBeCloseTo(1);
    }
  });

  it('met la galerie face à la route, sans fenêtre derrière elle', () => {
    const list = facadesOf(house, site());
    const [porch, ...more] = of(list, 'porch');
    expect(more).toEqual([]);
    expect(porch!.z).toBeCloseTo(4, 1);
    expect(porch!.x).toBeCloseTo(0);
    expect(porch!.yaw).toBeCloseTo(0);
    expect(of(list, 'window').some((f) => f.z > 4 && Math.abs(f.x) < 1.4 && f.y < 2)).toBe(false);
  });

  it('garde ses fenêtres de part et d’autre de la porte, même sur une petite maison', () => {
    const list = facadesOf({ ...house, w: 9.5 }, site());
    expect(of(list, 'window').filter((f) => f.z > 4 && f.y < 2)).toHaveLength(2);
  });

  it('coiffe une maison d’une cheminée, de pignons percés, et de lucarnes si le toit est long', () => {
    const small = facadesOf(house, site());
    expect(of(small, 'chimney')).toHaveLength(1);
    expect(of(small, 'window').filter((f) => f.y > 4.5)).toHaveLength(2);
    const long = facadesOf({ ...house, w: 22 }, site());
    expect(of(long, 'dormer').length).toBeGreaterThan(0);
    for (const f of of(long, 'dormer')) expect(f.z).toBeGreaterThan(0);
  });

  it('donne un étage de plus aux murs de 6 m, et ni cheminée ni pignon aux toits plats', () => {
    const tall = facadesOf({ ...house, wallM: 6, flat: true }, site());
    expect(new Set(of(tall, 'window').map((f) => Math.round(f.y * 10) / 10))).toEqual(new Set([1, 3.9]));
    expect(of(tall, 'chimney')).toEqual([]);
    expect(of(tall, 'dormer')).toEqual([]);
  });

  it('n’enterre aucune fenêtre dans un terrain qui monte', () => {
    const list = facadesOf(house, site({ groundAt: (x) => (x > 3 ? 2.5 : 0) }));
    expect(of(list, 'window').some((f) => f.x > 6 && f.y < 2.5)).toBe(false);
  });

  it('au village, met des devantures à la place de la galerie, et une allée depuis la route', () => {
    const wide = { ...house, w: 20 };
    const list = facadesOf(wide, site({ shop: true }));
    expect(of(list, 'porch')).toEqual([]);
    const shops = list.filter((f) => f.part.startsWith('shop'));
    expect(shops.length).toBeGreaterThanOrEqual(3);
    for (const f of shops) expect(f.z).toBeGreaterThan(3.9);
    const path = of(list, 'path');
    expect(path.length).toBeGreaterThan(3);
    // De la porte au trottoir, sans atteindre la chaussée (route en z = 20, trottoir à 4,5 m de l'axe).
    expect(Math.max(...path.map((f) => f.z))).toBeGreaterThan(14);
    expect(Math.max(...path.map((f) => f.z))).toBeLessThanOrEqual(15.5);
  });

  it('laisse l’allée sous la neige, l’hiver', () => {
    const list = facadesOf({ ...house, w: 20 }, site({ shop: true, snowy: true }));
    expect(of(list, 'path')).toEqual([]);
    expect(list.some((f) => f.part.startsWith('shop'))).toBe(true);
  });

  it('borde les quatre coins et pose un soubassement', () => {
    const list = facadesOf(house, site());
    expect(of(list, 'corner')).toHaveLength(4);
    for (const f of of(list, 'corner')) {
      expect(Math.abs(f.x)).toBeCloseTo(6);
      expect(Math.abs(f.z)).toBeCloseTo(4);
      expect(f.y).toBeCloseTo(-0.5);
      // Sous le toit : la planche ne perce pas le débord.
      expect(f.y + f.sy).toBeLessThan(4.45);
      expect(f.y + f.sy).toBeGreaterThan(4.2);
    }
    expect(of(list, 'plinth')).toHaveLength(1);
  });
});
