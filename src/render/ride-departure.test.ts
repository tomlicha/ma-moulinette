import { describe, expect, it } from 'vitest';
import { passagePose, toWorld } from '../domain/garage/portal';
import { chaseStart, CHASE_BACK_M, CHASE_UP_M, FOV_BASE, LOOK_AHEAD_M, lookHeight } from './core/ride-feel';
import { chaseFrame } from './garage/garage-camera';
import { anchorAt, chaseCameraAt } from './ride-departure';
import { forwardOf, sideOf } from './world/world-layout';

describe('départ du garage, côté route', () => {
  it('departureAnchor : la place de l’avatar, couloir compris', () => {
    const a = anchorAt({ x: 10, z: 20, heading: 0.6 }, 1.2, 33);
    const s = sideOf(0.6);
    expect(a.x).toBeCloseTo(10 + s.x * 1.2, 9);
    expect(a.z).toBeCloseTo(20 + s.z * 1.2, 9);
    expect(a.y).toBe(33);
    expect(a.heading).toBe(0.6);
  });

  it('chaseCameraAt : la caméra de la première image de la sortie', () => {
    const a = { x: 5, y: 10, z: -3, heading: 2.1 };
    const c = chaseCameraAt(a, 11);
    const f = forwardOf(a.heading);
    expect(c.position.x).toBeCloseTo(a.x - f.x * CHASE_BACK_M, 9);
    expect(c.position.y).toBeCloseTo(a.y + CHASE_UP_M, 9);
    expect(c.position.z).toBeCloseTo(a.z - f.z * CHASE_BACK_M, 9);
    expect(c.target.x).toBeCloseTo(a.x + f.x * LOOK_AHEAD_M, 9);
    expect(c.target.y).toBeCloseTo(lookHeight(a.y, 11), 9);
    expect(c.fovDeg).toBe(FOV_BASE);
  });

  it('la fin du plan du garage, ramenée dans le monde, est la caméra de la route : même place, même visée', () => {
    const a = { x: 5, y: 10, z: -3, heading: 2.1 };
    const aheadY = 11.5;
    const pose = chaseStart(a.y, aheadY);
    const g = passagePose();
    const end = chaseFrame(g, pose);
    const p = { garage: g, world: a };
    const pos = toWorld(p, end.position);
    const tgt = toWorld(p, end.target);
    const ride = chaseCameraAt(a, aheadY);
    expect(pos.x).toBeCloseTo(ride.position.x, 6);
    expect(pos.y).toBeCloseTo(ride.position.y, 6);
    expect(pos.z).toBeCloseTo(ride.position.z, 6);
    const dir = (u: typeof pos, v: typeof pos) => {
      const n = Math.hypot(v.x - u.x, v.y - u.y, v.z - u.z);
      return { x: (v.x - u.x) / n, y: (v.y - u.y) / n, z: (v.z - u.z) / n };
    };
    const d1 = dir(pos, tgt);
    const d2 = dir(ride.position, ride.target);
    expect(d1.x).toBeCloseTo(d2.x, 6);
    expect(d1.y).toBeCloseTo(d2.y, 6);
    expect(d1.z).toBeCloseTo(d2.z, 6);
    expect(end.fov).toBe(ride.fovDeg);
  });
});
