import { describe, expect, it } from 'vitest';
import type { RideEntry } from '../domain/progress/ride-entry';
import { rideFixture } from '../domain/progress/ride-fixture';
import { LevelWatch } from './level-watch';

function setup() {
  const past: RideEntry[] = [rideFixture(1, { load: 99 })];
  return { past, watch: new LevelWatch({ past: () => past, loops: [] }) };
}

describe('les niveaux passés en route', () => {
  it('rend un niveau passé une seule fois', () => {
    const { watch } = setup();
    const current = rideFixture(3, { load: 5 });
    expect(watch.update(current).fresh).toEqual([2]);
    expect(watch.update(current).fresh).toEqual([]);
  });

  it('ne fête pas ce que le compte apporte', () => {
    const { past, watch } = setup();
    const current = rideFixture(3, { load: 0.4 });
    expect(watch.update(current).level.level).toBe(1);
    past.push(rideFixture(2, { load: 500 })); // reçue du compte, faite un autre jour
    const after = watch.update(current);
    expect(after.level.level).toBeGreaterThan(1);
    expect(after.fresh).toEqual([]);
  });

  it('sans sortie comptée : le niveau du carnet', () => {
    const { watch } = setup();
    expect(watch.update(undefined)).toEqual({ level: { level: 1, into: 99, span: 100 }, fresh: [] });
  });
});
