import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { MONTREAL_REGION } from '../../domain/course/courses/montreal';
import { TREMBLANT_REGION } from '../../domain/course/courses/tremblant';
import { WinterMask } from './winter';
import { WorldLayout } from './world-layout';

describe('WinterMask', () => {
  const layout = new WorldLayout(COL_DES_ERABLES);

  it('ne marque que Montréal et Mont-Tremblant', () => {
    expect(MONTREAL_REGION.winter).toBe(true);
    expect(TREMBLANT_REGION.winter).toBe(true);
    const others = layout.regions.filter((r) => r.def.winter !== true).map((r) => r.def.id);
    expect(others).toEqual(['alpe-dhuez']);
  });

  it('vaut 0 partout hors de la saison', () => {
    const off = WinterMask.of(layout, false);
    expect(off.active).toBe(false);
    expect(off.at(1500, 4200)).toBe(0);
    expect(off.at(6000, 0)).toBe(0);
  });

  it('couvre Montréal et Tremblant, pas La Rive ni l’Alpe', () => {
    const on = WinterMask.of(layout, true);
    expect(on.active).toBe(true);
    expect(on.at(1500, 4200)).toBe(1);
    expect(on.at(6000, 0)).toBe(1);
    expect(on.at(0, 0)).toBe(0);
    expect(on.at(-3000, 0)).toBe(0);
  });

  it('suit le fondu du relief, sans frontière nette', () => {
    const on = WinterMask.of(layout, true);
    const k = on.at(4100, 0);
    expect(k).toBeGreaterThan(0);
    expect(k).toBeLessThan(1);
    expect(k).toBeCloseTo(WorldLayout.regionWeight(TREMBLANT_REGION, 4100, 0), 12);
    expect(on.at(1500, 3600)).toBeCloseTo(WorldLayout.regionWeight(MONTREAL_REGION, 1500, 3600), 12);
  });

  it('déborde de Montréal vers l’ouest : les collines vues de l’avenue du Parc sont blanches', () => {
    const on = WinterMask.of(layout, true);
    expect(WorldLayout.regionWeight(MONTREAL_REGION, -600, 4200)).toBeLessThan(0.5);
    expect(on.at(-600, 4200)).toBe(1);
    expect(on.at(-1600, 4200)).toBe(0);
  });

  it('construit son nœud de carte graphique une seule fois', () => {
    const on = WinterMask.of(layout, true);
    expect(on.node()).toBe(on.node());
  });
});
