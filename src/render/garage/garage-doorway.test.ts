import { describe, expect, it } from 'vitest';
import { Doorway } from './garage-doorway';

const FRAME = 1 / 60;
const run = (door: Doorway, seconds: number) => {
  for (let t = 0; t < seconds - 1e-9; t += FRAME) door.step(FRAME);
};

describe('le rideau de la porte', () => {
  it('sans monde, il est levé sur le décor peint et rien ne bouge', () => {
    const door = new Doorway();
    door.step(FRAME);
    expect([door.lift, door.decor, door.see, door.moving, door.down]).toEqual([1, true, false, false, false]);
  });

  it('shut : baissé d’un coup, rien derrière', () => {
    const door = new Doorway();
    door.shut();
    expect([door.lift, door.decor, door.see, door.moving, door.down]).toEqual([0, false, false, false, true]);
  });

  it('ouvert sur le monde : il se lève, la route derrière dès qu’il quitte le sol', () => {
    const door = new Doorway();
    door.shut();
    door.setPortal('open');
    door.step(FRAME);
    expect([door.see, door.decor]).toEqual([true, false]);
    run(door, 1);
    expect([door.lift, door.moving]).toEqual([1, false]);
  });

  it('se ferme sur le monde : la route reste visible pendant la descente', () => {
    const door = new Doorway();
    door.shut();
    door.setPortal('open');
    run(door, 1);
    door.setPortal('closed');
    run(door, 0.3);
    expect([door.see, door.decor, door.down]).toEqual([true, false, false]);
    run(door, 1);
    expect([door.see, door.down]).toEqual([false, true]);
  });

  it('une descente commencée se finit avant de se relever', () => {
    const door = new Doorway();
    door.setPortal('closed');
    run(door, 0.3);
    const halfway = door.lift;
    door.setPortal('open');
    door.step(FRAME);
    expect(door.lift).toBeLessThan(halfway);
    expect(door.decor).toBe(true);
    let lowest = door.lift;
    for (let k = 0; k < 120; k++) {
      door.step(FRAME);
      lowest = Math.min(lowest, door.lift);
      if (door.see) expect(lowest).toBe(0);
    }
    expect([lowest, door.lift, door.see]).toEqual([0, 1, true]);
  });

  it('monde indisponible : le rideau se lève sur le décor peint', () => {
    const door = new Doorway();
    door.shut();
    door.setPortal('off');
    run(door, 1);
    expect([door.lift, door.decor, door.see]).toEqual([1, true, false]);
  });
});
