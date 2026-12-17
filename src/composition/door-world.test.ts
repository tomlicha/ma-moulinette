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

const OPENING = { x: 100, y: 50, w: 300, h: 200 };

function setup(over: { slow?: boolean } = {}) {
  const drawn: number[] = [];
  const clips: unknown[] = [];
  const frameHooks = new Set<() => void>();
  const garageFrame = { x: 1.875, z: 0, yaw: Math.PI, speed: 0, act: 'wait', chase: 0, exitDoor: false };
  const ride = {
    departureAnchor: vi.fn(() => ({ x: 0, y: 0, z: 0, heading: 0 })),
    drawDeparture: (_: unknown, __: number, clip?: unknown) => (drawn.push(now), clips.push(clip)),
    endDeparture: vi.fn(),
    snapCamera: vi.fn(),
    prepared: () => Promise.resolve(),
  };
  const view = {
    slow: over.slow ?? false,
    zoomed: false,
    doorDown: true,
    setPortal: vi.fn(),
    setRiderHidden: vi.fn(),
    doorOpening: () => OPENING,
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
    stage: { frame: garageFrame as never, redraw: () => {} },
    view: () => view as never,
    frameHooks,
    reducedMotion: false,
  });
  /** Images du garage à 60 par seconde pendant `ms` (il marche, ou sa porte bouge). */
  const garageRuns = (ms: number) => {
    for (let t = 0; t < ms; t += 1000 / 60) {
      run(1000 / 60);
      for (const hook of frameHooks) hook();
    }
  };
  return { door, drawn, clips, garageFrame, garageRuns, ride, view, setCourse, go: w.router.go };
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

  it('ouverte : le départ du parcours choisi, dessiné environ 10 fois par seconde', async () => {
    const t = setup();
    t.door.setVisible(true);
    await settle();
    expect(t.setCourse).toHaveBeenCalledWith('boucle');
    expect(t.view.setPortal).toHaveBeenLastCalledWith('open');
    run(1000);
    expect(t.drawn.length).toBeGreaterThanOrEqual(10);
    expect(t.drawn.length).toBeLessThanOrEqual(12);
  });

  it('il marche dans le garage : la route garde sa cadence, et ne se dessine que dans l’ouverture', async () => {
    const t = setup();
    t.door.setVisible(true);
    await settle();
    t.drawn.length = t.clips.length = 0;
    t.garageRuns(1000);
    expect(t.drawn.length).toBeGreaterThanOrEqual(9);
    expect(t.drawn.length).toBeLessThanOrEqual(11);
    expect(t.clips.every((c) => c === OPENING)).toBe(true);
  });

  it('pendant un départ, 30 images par seconde tant que la caméra ne bouge pas', async () => {
    const t = setup();
    t.door.setVisible(true);
    await settle();
    t.garageFrame.exitDoor = true;
    t.drawn.length = 0;
    t.garageRuns(1000);
    expect(t.drawn.length).toBeGreaterThanOrEqual(29);
    expect(t.drawn.length).toBeLessThanOrEqual(31);
  });

  it('la caméra avance vers la porte : la route suit le garage image par image', async () => {
    const t = setup();
    t.door.setVisible(true);
    await settle();
    Object.assign(t.garageFrame, { exitDoor: true, chase: 0.4 });
    t.drawn.length = 0;
    t.garageRuns(1000);
    expect(t.drawn.length).toBeGreaterThanOrEqual(59);
  });

  it('caméra de près ou en chemin (vestiaire, vitrine) : rien n’est redessiné derrière la porte, et la route reprend au retour', async () => {
    const t = setup();
    t.door.setVisible(true);
    await settle();
    t.view.zoomed = true;
    t.drawn.length = 0;
    t.garageRuns(1500); // il marche, la caméra glisse, les boutons bougent : aucune image de la route
    expect(t.drawn.length).toBe(0);
    t.view.zoomed = false;
    t.garageRuns(1000);
    expect(t.drawn.length).toBeGreaterThanOrEqual(9);
  });

  it('rendu logiciel, caméra de près : les images du garage ne redessinent pas la route non plus', async () => {
    const t = setup({ slow: true });
    t.door.setVisible(true);
    await settle();
    t.view.zoomed = true;
    t.drawn.length = 0;
    t.garageRuns(500);
    expect(t.drawn.length).toBe(0);
    t.view.zoomed = false;
    t.garageRuns(100);
    expect(t.drawn.length).toBeGreaterThan(0);
  });

  it('un départ ne s’arrête jamais pour un zoom qui finit : la route suit', async () => {
    const t = setup();
    t.door.setVisible(true);
    await settle();
    t.view.zoomed = true;
    Object.assign(t.garageFrame, { exitDoor: true, chase: 0.4 });
    t.drawn.length = 0;
    t.garageRuns(1000);
    expect(t.drawn.length).toBeGreaterThanOrEqual(59);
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
    // Sans boucle, chaque image du garage (une taille qui change) la redessine.
    t.garageRuns(100);
    expect(t.drawn.length).toBeGreaterThan(5);
  });
});
