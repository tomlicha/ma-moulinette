import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DoorPortal } from '../domain/garage/door-portal';
import { passagePose, type WorldAnchor } from '../domain/garage/portal';
import { DoorOnWorld } from './door-on-world';
import type { Wiring } from './wiring';

let frames: FrameRequestCallback[] = [];
let now = 0;
/** Une image : l'horloge avance de 16 ms et les rappels en attente sont appelés. */
const tick = () => {
  now += 16;
  const due = frames;
  frames = [];
  for (const cb of due) cb(now);
};

function setup() {
  const drawn: number[] = [];
  const ride = {
    departureAnchor: () => ({ x: 0, y: 0, z: 0, heading: 0 }),
    drawDeparture: () => drawn.push(now),
    endDeparture: vi.fn(),
  };
  const scene = {
    setPortal: vi.fn(),
    setRiderHidden: vi.fn(),
    last: () => ({
      frame: { x: 1.875, z: 0, yaw: Math.PI, speed: 0, act: 'wait', chase: 0 },
      camera: { fov: 40, position: { x: 1.9, y: 1.6, z: 3 }, target: { x: 1.9, y: 1, z: -2 } },
    }),
    onFrame: () => () => {},
    portalTo: (world: WorldAnchor) => new DoorPortal({ garage: passagePose(), world }),
  };
  const w = { departureStage: { portal: scene }, rideViews: { view: ride } } as unknown as Wiring;
  return { door: new DoorOnWorld(w), drawn, ride };
}

beforeEach(() => {
  frames = [];
  now = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('performance', { now: () => now });
  vi.stubGlobal('document', { querySelector: () => ({ hidden: true, classList: { add() {}, remove() {} } }) });
});
afterEach(() => vi.unstubAllGlobals());

describe('DoorOnWorld : la sonde', () => {
  it('cesse de dessiner la route dès que la porte se referme, et répond non', async () => {
    const { door, drawn } = setup();
    const deps = door.deps(() => {})!;
    const verdict = deps.probe();
    for (let i = 0; i < 5; i++) tick();
    deps.close();
    const before = drawn.length;
    for (let i = 0; i < 40; i++) tick();
    expect(drawn.length).toBe(before);
    await expect(verdict).resolves.toBe(false);
  });

  it('répond oui quand les images tiennent', async () => {
    const { door } = setup();
    const verdict = door.deps(() => {})!.probe();
    for (let i = 0; i < 40; i++) tick();
    await expect(verdict).resolves.toBe(true);
  });
});
