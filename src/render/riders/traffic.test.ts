import { describe, expect, it } from 'vitest';
import type { RemoteRiderView } from '../../infra/net/world-client';
import { Traffic } from './traffic';

const at = (x: number) => ({ edgeId: 'e', d: x, x, y: 0, z: 0, heading: 0 }) as unknown as RemoteRiderView['point'];
const remote = (slot: number, x: number, speedMs: number) => ({ slot, point: at(x), speedMs }) as RemoteRiderView;

describe('Traffic', () => {
  it('donne la vitesse en travers du joueur et des autres, pour orienter les vélos', () => {
    const traffic = new Traffic(-1.6);
    let self = 0;
    let fastest = 0;
    for (let i = 0; i < 120; i++) {
      traffic.update(0.05, { point: at((self += 0.5)), speedMs: 10 }, [remote(2, 15, 0)]);
      fastest = Math.max(fastest, traffic.selfDrift);
    }
    expect(fastest).toBeGreaterThan(0.5);
    expect(traffic.driftOf(2)).toBeLessThan(0.01); // il serre à droite, ou ne bouge plus
    expect(traffic.driftOf(42)).toBe(0);
  });

  it('au départ, le joueur ne saute pas de côté quand d’autres attendent sur la ligne', () => {
    const traffic = new Traffic(-1.6);
    const others = [remote(2, 0, 0), remote(7, 0, 0)];
    // Pendant le départ du garage, l'avatar est tenu dans sa voie.
    for (let i = 0; i < 60; i++) {
      traffic.update(0.05, { point: at(0), speedMs: 0 }, others);
      traffic.holdSelf();
    }
    let last = -1.6;
    for (let i = 0; i < 60; i++) {
      const { self } = traffic.update(0.05, { point: at(0), speedMs: 0 }, others);
      expect(Math.abs(self - last)).toBeLessThan(0.08);
      last = self;
    }
  });

  it('paraît dans sa voie à la première image', () => {
    const traffic = new Traffic(-1.6);
    expect(traffic.update(0.05, { point: at(0), speedMs: 0 }, [remote(2, 0, 0), remote(7, 0, 0)]).self).toBeCloseTo(-1.6, 1);
  });
});

describe('Traffic en peloton', () => {
  it('ma place dans le peloton déplace ma voie', () => {
    const traffic = new Traffic(-1.6);
    let self = 0;
    for (let i = 0; i < 100; i++) self = traffic.update(0.05, { point: at(0), speedMs: 8, sideM: 0.6 }, []).self;
    expect(self).toBeCloseTo(-1, 1);
  });
});
