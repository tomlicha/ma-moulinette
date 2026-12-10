import { describe, expect, it } from 'vitest';
import { doorTarget, Doorway, outsideShown } from './garage-doorway';

describe('la porte du garage', () => {
  it('est levée au repos, baissée seulement quand le départ la retient', () => {
    expect(doorTarget('off', false)).toBe(1);
    expect(doorTarget('off', true)).toBe(1);
    expect(doorTarget('closed', true)).toBe(0);
    expect(doorTarget('open', true)).toBe(1);
  });

  it('le dehors reste tant que le rideau descend, et cède la place à la route', () => {
    expect(outsideShown('off', 1)).toBe(true);
    expect(outsideShown('closed', 0.5)).toBe(true);
    expect(outsideShown('closed', 0)).toBe(false);
    expect(outsideShown('open', 1)).toBe(false);
  });
});

describe('le rideau au départ', () => {
  const FRAME = 1 / 60;
  const run = (door: Doorway, seconds: number, departing = true) => {
    for (let t = 0; t < seconds - 1e-9; t += FRAME) door.step(departing, FRAME);
  };

  it('route prête avant qu’il soit baissé : il finit de descendre, puis se lève dessus', () => {
    const door = new Doorway();
    door.setPortal('closed');
    run(door, 0.5);
    const halfway = door.lift;
    expect(halfway).toBeGreaterThan(0);
    door.setPortal('open');
    door.step(true, FRAME);
    expect(door.lift).toBeLessThan(halfway);
    expect(door.outside).toBe(true);
    let lowest = door.lift;
    for (let k = 0; k < 120; k++) {
      door.step(true, FRAME);
      lowest = Math.min(lowest, door.lift);
      // La route ne se découvre qu'une fois le rideau passé par le bas.
      if (!door.outside) expect(lowest).toBe(0);
    }
    expect(lowest).toBe(0);
    expect(door.lift).toBe(1);
    expect(door.outside).toBe(false);
  });

  it('annulé pendant la descente : il remonte sur le dehors', () => {
    const door = new Doorway();
    door.setPortal('closed');
    run(door, 0.3);
    door.setPortal('off');
    run(door, 1, false);
    expect(door.lift).toBe(1);
    expect(door.outside).toBe(true);
    expect(door.moving).toBe(false);
  });

  it('au repos, il est levé et rien ne bouge', () => {
    const door = new Doorway();
    door.step(false, FRAME);
    expect([door.lift, door.outside, door.moving]).toEqual([1, true, false]);
  });
});
