import { describe, expect, it } from 'vitest';
import { centerOf, OBJECTS, ROOM, SCREEN_FACE, WALL_POSTERS, wallPlaces } from './layout';

describe('l’écran de l’ordinateur du garage', () => {
  const C = OBJECTS.computer;

  it('la face tient dans l’écran, et l’écran dans la pièce', () => {
    for (const i of [0, 1, 2] as const) {
      expect(SCREEN_FACE.min[i]).toBeGreaterThanOrEqual(C.min[i]);
      expect(SCREEN_FACE.max[i]).toBeLessThanOrEqual(C.max[i]);
    }
    expect(C.max[0]).toBeLessThan(ROOM.halfWidth);
  });

  it('au format large, comme l’écran qui s’ouvre dessus', () => {
    const ratio = (SCREEN_FACE.max[0] - SCREEN_FACE.min[0]) / (SCREEN_FACE.max[1] - SCREEN_FACE.min[1]);
    expect(ratio).toBeGreaterThan(1.55);
    expect(ratio).toBeLessThan(1.7);
  });
});

describe('les affiches du mur de droite', () => {
  const [first, last] = [WALL_POSTERS[0]!, WALL_POSTERS.at(-1)!];

  it('laissent un espace avec le coin du fond', () => {
    expect(first.min[2] - ROOM.back).toBeGreaterThanOrEqual(0.15);
    expect(last.max[2]).toBeLessThan(ROOM.front);
  });

  it('seule, « Proposer » glisse au milieu quand on se tourne vers le mur, à la même taille', () => {
    const middle = (first.min[2] + last.max[2]) / 2;
    // Au repos elle reste près du coin : au milieu, le bouton du son la cacherait sur téléphone.
    expect(wallPlaces(true, 0)).toEqual(WALL_POSTERS);
    const [alone, ...others] = wallPlaces(true, 1);
    expect(centerOf(alone!)[2]).toBeCloseTo(middle);
    expect(centerOf(wallPlaces(true, 0.5)[0]!)[2]).toBeCloseTo((centerOf(first)[2] + middle) / 2);
    for (const i of [0, 1, 2] as const) expect(alone!.max[i] - alone!.min[i]).toBeCloseTo(first.max[i] - first.min[i]);
    expect(others).toEqual(WALL_POSTERS.slice(1));
    expect(wallPlaces(false, 1)).toBe(WALL_POSTERS);
  });

  it('se touchent au repos par le bouton des affiches', () => {
    expect(first.min[2]).toBeGreaterThanOrEqual(OBJECTS.rides.min[2]);
    expect(first.max[2]).toBeLessThanOrEqual(OBJECTS.rides.max[2]);
  });
});
