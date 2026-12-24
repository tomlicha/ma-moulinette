import { describe, expect, it } from 'vitest';
import { ClimbCounter, recordedClimbM } from './climb-counter';

describe('ClimbCounter', () => {
  it('ne cumule que les montées', () => {
    const c = new ClimbCounter();
    for (const a of [100, 105, 103, 110, 90]) c.add(a);
    expect(c.total).toBe(12);
    c.reset();
    c.add(50);
    expect(c.total).toBe(0);
  });

  it('un saut oublie la dernière altitude et garde le total', () => {
    const c = new ClimbCounter();
    c.add(100);
    c.add(110);
    c.jump();
    c.add(400);
    expect(c.total).toBe(10);
    c.add(405);
    expect(c.total).toBe(15);
  });
});

describe('recordedClimbM', () => {
  it('cumule les montées d’échantillons, sans celle qui mène à un échantillon déplacé', () => {
    const samples = [{ altitudeM: 100 }, { altitudeM: 104 }, {}, { altitudeM: 400, relocated: true }, { altitudeM: 401 }];
    expect(recordedClimbM(samples)).toBe(5);
  });
});
