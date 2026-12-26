import { describe, expect, it } from 'vitest';
import type { WorkoutStep } from '../workout/model';
import { EffortZone, referenceW } from './effort-zone';
import { IDLE_POWER_W } from './follow';

const step = (from: number, to = from, over: object = {}): WorkoutStep =>
  ({ kind: 'steady', durationS: 100, target: { kind: 'ftp', from, to }, ...over }) as WorkoutStep;
const run = (z: EffortZone, s: number, powerW: number, refW = 200, stepElapsedS = 100) => {
  let zone = z.zone;
  for (let i = 0; i < s; i++) zone = z.update(1, powerW, refW, stepElapsedS);
  return zone;
};

describe('referenceW', () => {
  it('la consigne écrite : palier, rampe, watts, bande, libre', () => {
    expect(referenceW(step(0.9), 10, 250, 0)).toBe(225);
    expect(referenceW(step(0.5, 0.7), 50, 250, 0)).toBe(150);
    expect(referenceW(step(0, 0, { target: { kind: 'watts', from: 180, to: 180 } }), 0, 250, 0)).toBe(180);
    const band = step(0.6, 0.7, { targetRange: true });
    expect([150, 130, 100].map((p) => referenceW(band, 0, 200, p))).toEqual([140, 130, 120]);
    expect(referenceW(step(0, 0, { kind: 'free', target: { kind: 'free' } }), 0, 200, 90)).toBe(200);
  });
});

describe('EffortZone', () => {
  it('devant après 15 s au-dessus de 103 %, pas avant', () => {
    const z = new EffortZone();
    expect(run(z, 14, 210)).toBe('pack');
    expect(run(z, 1, 210)).toBe('front');
  });

  it('on ne sort d’une place qu’au-delà d’une marge', () => {
    const z = new EffortZone();
    run(z, 15, 210);
    expect(run(z, 15, 204)).toBe('front');
    expect(run(z, 15, 200)).toBe('pack');
    expect(run(z, 15, 188)).toBe('back');
    expect(run(z, 15, 192)).toBe('back');
    expect(run(z, 15, 195)).toBe('pack');
  });

  it('une roue libre de moins de 3 s ne change rien ; plus longue, elle compte', () => {
    const z = new EffortZone();
    run(z, 30, 200);
    expect(run(z, 3, IDLE_POWER_W)).toBe('pack');
    expect(run(z, 15, 200)).toBe('pack');
    expect(run(z, 5, 0)).toBe('back');
  });

  it('les 5 premières secondes d’un bloc ne comptent pas', () => {
    const z = new EffortZone();
    run(z, 15, 200);
    expect(run(z, 30, 0, 200, 4)).toBe('pack');
  });

  it('des fractions de 15 s : la mesure enjambe les blocs', () => {
    const z = new EffortZone();
    for (let block = 0; block < 6; block++) for (let s = 1; s <= 15; s++) z.update(1, 210, 200, s);
    expect(z.zone).toBe('front');
  });

  it('consigne nulle : rien à comparer ; reset revient dedans', () => {
    const z = new EffortZone();
    expect(run(z, 30, 100, 0)).toBe('pack');
    run(z, 15, 210);
    z.reset();
    expect(z.zone).toBe('pack');
    expect(run(z, 14, 210)).toBe('pack');
  });
});
