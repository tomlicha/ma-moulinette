import { describe, expect, it } from 'vitest';
import { PLACES, placeMix, type Surroundings } from './places';

const field: Surroundings = { trees: 0, city: 0, water: 0, waterPan: 0, winter: 0, night: false };
const forest = { ...field, trees: 1 };

describe('placeMix', () => {
  it('le jour en forêt : les oiseaux devant, le vent dans les arbres derrière', () => {
    const m = placeMix(forest, 'asphalt');
    expect(m.birds.level).toBe(1);
    expect(m.woods.level).toBeLessThan(m.birds.level);
    expect(m.woods.level).toBeGreaterThan(0);
  });

  it('la nuit ou sous la neige, seulement le vent dans les arbres', () => {
    for (const s of [{ ...forest, night: true }, { ...forest, winter: 1 }]) {
      const m = placeMix(s, 'asphalt');
      expect(m.birds.level).toBe(0);
      expect(m.woods.level).toBe(1);
    }
  });

  it('un lac s’entend de son côté, et se tait gelé', () => {
    expect(placeMix({ ...field, water: 0.8, waterPan: -0.6 }, 'asphalt').water).toEqual({ level: 0.8, pan: -0.6 });
    expect(placeMix({ ...field, water: 0.8, winter: 1 }, 'asphalt').water.level).toBe(0);
  });

  it('la ville couvre les oiseaux de ses arbres', () => {
    const m = placeMix({ ...forest, city: 1 }, 'asphalt');
    expect(m.city.level).toBe(1);
    expect(m.birds.level).toBeLessThan(0.5);
  });

  it('rien en cabine, dans le ciel, entre les tribunes, ni avant que la vue ne dise où l’on est', () => {
    const everything = { ...forest, city: 1, water: 1 };
    for (const m of [placeMix(everything, 'cabin'), placeMix(everything, 'sky'), placeMix(everything, 'concrete'), placeMix(undefined, 'asphalt')]) {
      for (const p of PLACES) expect(m[p].level).toBe(0);
    }
  });

  it('une valeur absurde ne passe pas', () => {
    const m = placeMix({ trees: NaN, city: 3, water: -1, waterPan: NaN, winter: 0, night: false }, 'asphalt');
    expect(m.city.level).toBe(1);
    expect([m.birds.level, m.woods.level, m.water.level, m.water.pan]).toEqual([0, 0, 0, 0]);
  });
});
