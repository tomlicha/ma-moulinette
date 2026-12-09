import { describe, expect, it } from 'vitest';
import { CHASE_BACK_M, cameraOutside, passagePose, riderOutside, toWorld, yawToHeading, type Placement } from './portal';

const world = { x: 120, y: 35, z: -40, heading: 0.7 };
const p: Placement = { garage: passagePose(), world };
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

describe('porte sur le monde', () => {
  it('toWorld maps the passage pose onto the anchor', () => {
    const g = p.garage;
    const v = toWorld(p, { x: g.x, y: 0, z: g.z });
    expect(v.x).toBeCloseTo(world.x, 9);
    expect(v.y).toBeCloseTo(world.y, 9);
    expect(v.z).toBeCloseTo(world.z, 9);
  });

  it('forward in the garage is forward on the road', () => {
    const g = p.garage;
    const v = toWorld(p, { x: g.x + Math.sin(g.yaw), y: 0, z: g.z + Math.cos(g.yaw) });
    expect(v.x).toBeCloseTo(world.x + Math.cos(world.heading), 9);
    expect(v.z).toBeCloseTo(world.z + Math.sin(world.heading), 9);
  });

  it('distances are kept', () => {
    const a = toWorld(p, { x: 1, y: 0.5, z: -2 });
    const b = toWorld(p, { x: 1 + 3.2 * Math.cos(0.4), y: 0.5, z: -2 + 3.2 * Math.sin(0.4) });
    expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeCloseTo(3.2, 9);
  });

  it('yawToHeading follows toWorld', () => {
    expect(wrap(yawToHeading(p, p.garage.yaw) - world.heading)).toBeCloseTo(0, 9);
    for (const yaw of [Math.PI + 0.5, Math.PI - Math.PI / 2, 0.3]) {
      const g = p.garage;
      const ahead = toWorld(p, { x: g.x + Math.sin(yaw), y: 0, z: g.z + Math.cos(yaw) });
      const h = yawToHeading(p, yaw);
      expect(ahead.x).toBeCloseTo(world.x + Math.cos(h), 9);
      expect(ahead.z).toBeCloseTo(world.z + Math.sin(h), 9);
    }
  });

  it('passage pose', () => {
    const g = passagePose();
    expect(g.z).toBeCloseTo(-6.48, 9);
    expect(g.x).toBe(1.875);
    expect(g.yaw).toBe(Math.PI);
    expect(cameraOutside(g.z + CHASE_BACK_M)).toBe(true);
    expect(cameraOutside(g.z + CHASE_BACK_M + 0.2)).toBe(false);
  });

  it('rider outside once the whole bike is past the door', () => {
    expect(riderOutside(-2.95)).toBe(true);
    expect(riderOutside(-2.5)).toBe(false);
  });
});
