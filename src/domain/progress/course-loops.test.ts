import { describe, expect, it } from 'vitest';
import { WORLDS } from '../course/courses/worlds';
import { Journey } from '../sim/journey';
import { courseLoops, rodeLoop } from './course-loops';

const loops = courseLoops(WORLDS);

describe('parcours bouclés', () => {
  it.each(loops.map((l) => [l.id, l] as const))('%s : un tour roulé sans toucher aux carrefours le boucle', (id, loop) => {
    const journey = new Journey(WORLDS, id);
    const lengthM = WORLDS.courseStats(WORLDS.course(id)!).lengthM;
    for (let d = 0; d <= lengthM + 100; d += 20) journey.update(d);
    expect(rodeLoop(journey.riddenRoads(lengthM + 1), loop)).toBe(true);
  });

  it.each(loops.map((l) => [l.id, l] as const))('%s : à une route près, il n’est pas bouclé', (_id, loop) => {
    expect(rodeLoop(loop.roads.slice(0, -1), loop)).toBe(false);
  });

  it('accepte une boucle prise en route, pas à contresens', () => {
    const loop = { id: 'x', name: 'x', roads: ['>a', '>b', '>c'] };
    expect(rodeLoop(['>c', '>a', '>b'], loop)).toBe(true);
    expect(rodeLoop(['<c', '<b', '<a'], loop)).toBe(false);
    expect(rodeLoop(['>a', '>b', '>a', '>c'], loop)).toBe(false);
  });
});
