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
      traffic.update(0.05, { point: at((self += 0.5)), speedMs: 10 }, [remote(5, 15, 0)]);
      fastest = Math.max(fastest, traffic.selfDrift);
    }
    expect(fastest).toBeGreaterThan(0.5);
    expect(traffic.driftOf(5)).toBeLessThanOrEqual(0);
    expect(traffic.driftOf(42)).toBe(0);
  });
});
