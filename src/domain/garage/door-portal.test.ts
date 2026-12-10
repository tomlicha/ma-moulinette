import { describe, expect, it } from 'vitest';
import { DEFAULT_NEAR_M, DoorPortal } from './door-portal';
import { passagePose, toWorld, yawToHeading, type Placement } from './portal';
import type { GarageFrame } from './director';

const placement: Placement = { garage: passagePose(), world: { x: 50, y: 8, z: 20, heading: -0.4 } };
const camera = { fov: 41, position: { x: 1.9, y: 1.6, z: 3 }, target: { x: 1.9, y: 1, z: -2 } };
const frame = (z: number, act: GarageFrame['act'] = 'ride'): GarageFrame =>
  ({ x: 1.875, z, yaw: Math.PI, speed: 2.5, act, chase: 1, exitDoor: true }) as unknown as GarageFrame;

describe('DoorPortal', () => {
  const portal = new DoorPortal(placement);

  it('near plane at the door while the camera is inside: nothing of the world between camera and door', () => {
    // Caméra à z 3, porte à −1,98 : 4,98 m ; le plan proche s'arrête juste avant la porte.
    const near = portal.frame(frame(-2), camera, 0).ride.camera.near;
    expect(near).toBeGreaterThan(4.98 * 0.85);
    expect(near).toBeLessThan(4.98);
  });

  it('near plane back to normal once the camera is past the door', () => {
    const out = { ...camera, position: { x: 1.875, y: 1.85, z: -2.1 } };
    expect(portal.frame(frame(-6.5), out, 80).ride.camera.near).toBe(DEFAULT_NEAR_M);
  });

  it('rider hidden while inside', () => {
    expect(portal.frame(frame(-1.5, 'wait'), camera, 0).ride.rider.visible).toBe(false);
    expect(portal.frame(frame(-2.5), camera, 80).riderOut).toBe(false);
  });

  it('rider shown at the threshold, where the garage rider is', () => {
    const r = portal.frame(frame(-2.95), camera, 80);
    expect(r.riderOut).toBe(true);
    expect(r.ride.rider.visible).toBe(true);
    const at = toWorld(placement, { x: 1.875, y: 0, z: -2.95 });
    expect(r.ride.rider.position).toEqual(at);
    expect(r.ride.rider.heading).toBeCloseTo(yawToHeading(placement, Math.PI), 9);
    expect(r.ride.rider.cadenceRpm).toBe(80);
    expect(r.ride.rider.speedMs).toBe(2.5);
  });

  it('foot down: the road rider takes the garage rider’s grounding', () => {
    const r = portal.frame({ ...frame(-6.5), grounded: 0.5 }, camera, 0);
    expect(r.ride.rider.grounded).toBe(0.5);
  });

  it('camera mapped into the world, field of view kept', () => {
    const r = portal.frame(frame(-2), camera, 0);
    expect(r.ride.camera.position).toEqual(toWorld(placement, camera.position));
    expect(r.ride.camera.target).toEqual(toWorld(placement, camera.target));
    expect(r.ride.camera.fovDeg).toBe(41);
    expect(r.cameraOut).toBe(false);
  });

  it('cameraOut once the camera is past the door', () => {
    const out = { ...camera, position: { x: 1.875, y: 1.85, z: -2.1 } };
    expect(portal.frame(frame(-6.5), out, 80).cameraOut).toBe(true);
  });
});
