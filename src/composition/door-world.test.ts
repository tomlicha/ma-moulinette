import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { composeDoorWorld } from './door-world';
import type { Wiring } from './wiring';

let frames: Map<number, FrameRequestCallback>;
let next = 0;
let now = 0;
/** La section Sortie sous l'accueil, et ce qui écoute le changement d'écran. */
let section: { hidden: boolean; classes: Set<string>; classList: { add(c: string): void; remove(c: string): void } };
let onHash: (() => void)[];
/** Images d'écran à 60 par seconde pendant `ms`. */
const run = (ms: number) => {
  for (let t = 0; t < ms; t += 1000 / 60) {
    now += 1000 / 60;
    const due = [...frames.values()];
    frames.clear();
    for (const cb of due) cb(now);
  }
};
const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

function setup(over: { slow?: boolean } = {}) {
  const drawn: number[] = [];
  const ride = {
    departureAnchor: vi.fn(() => ({ x: 0, y: 0, z: 0, heading: 0 })),
    drawDeparture: () => drawn.push(now),
    endDeparture: vi.fn(),
    snapCamera: vi.fn(),
    prepared: () => Promise.resolve(),
  };
  const view = {
    slow: over.slow ?? false,
    doorDown: true,
    setPortal: vi.fn(),
    setRiderHidden: vi.fn(),
    cameraFrame: () => ({ fov: 40, position: { x: 1.9, y: 1.6, z: 3 }, target: { x: 1.9, y: 1, z: -2 } }),
  };
  const setCourse = vi.fn();
  const w = {
    rideViews: { view: ride, gaveUp: false, on: () => () => {}, start: () => {} },
    rideSession: { active: false },
    runActive: () => false,
    runLive: () => undefined,
    home: { selectedCourseId: () => 'boucle' },
    journey: { setCourse },
    syncViewWorld: () => {},
    router: { go: vi.fn() },
  } as unknown as Wiring;
  const door = composeDoorWorld(w, {
    stage: { frame: { x: 1.875, z: 0, yaw: Math.PI, speed: 0, act: 'wait', chase: 0 } as never, redraw: () => {} },
    view: () => view as never,
    frameHooks: new Set(),
    reducedMotion: false,
  });
  return { door, drawn, ride, view, setCourse, go: w.router.go };
}

beforeEach(() => {
  frames = new Map();
  now = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => (frames.set(++next, cb), next));
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  vi.stubGlobal('performance', { now: () => now });
  const classes = new Set<string>();
  section = { hidden: true, classes, classList: { add: (c) => void classes.add(c), remove: (c) => void classes.delete(c) } };
  onHash = [];
  vi.stubGlobal('document', { querySelector: () => section });
  vi.stubGlobal('addEventListener', (type: string, cb: () => void) => void (type === 'hashchange' && onHash.push(cb)));
});
afterEach(() => vi.unstubAllGlobals());

describe('la porte branchée sur la route', () => {
  it('au passage, la route reste à l’écran tant que le routeur n’a pas montré la Sortie', async () => {
    const t = setup();
    t.door.setVisible(true);
    await settle();
    t.door.pass();
    expect(t.go).toHaveBeenCalledWith('sortie');
    // `hashchange` n'est pas encore passé : la section est toujours cachée, elle doit rester dessous.
    expect(section.classes.has('ride-underlay')).toBe(true);
    section.hidden = false; // le routeur
    for (const cb of onHash) cb();
    expect(section.classes.has('ride-underlay')).toBe(false);
    expect(section.classes.has('ride-arriving')).toBe(true);
  });

  it('ouverte : le départ du parcours choisi, dessiné environ 30 fois par seconde', async () => {
    const t = setup();
    t.door.setVisible(true);
    await settle();
    expect(t.setCourse).toHaveBeenCalledWith('boucle');
    expect(t.view.setPortal).toHaveBeenLastCalledWith('open');
    run(1000);
    expect(t.drawn.length).toBeGreaterThanOrEqual(29);
    expect(t.drawn.length).toBeLessThanOrEqual(32);
  });

  it('accueil quitté : plus rien ne dessine, la route reprend sa poursuite', async () => {
    const t = setup();
    t.door.setVisible(true);
    await settle();
    t.door.setVisible(false);
    const before = t.drawn.length;
    run(500);
    expect(t.drawn.length).toBe(before);
    expect(t.ride.endDeparture).toHaveBeenCalled();
    expect(t.ride.snapCamera).toHaveBeenCalled();
  });

  it('rendu logiciel : le monde est dessiné, sans boucle', async () => {
    const t = setup({ slow: true });
    t.door.setVisible(true);
    await settle();
    run(500);
    expect(t.drawn.length).toBe(1);
  });
});
