import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { composeDoorWorld } from './door-world';
import type { Wiring } from './wiring';

let frames: Map<number, FrameRequestCallback>;
let next = 0;
let now = 0;
/** La section Sortie sous l'accueil, et ce qui écoute le changement d'écran. */
let section: { hidden: boolean; classes: Set<string>; classList: { add(c: string): void; remove(c: string): void }; querySelector: () => typeof canvas };
let canvas: { style: { transform: string; transformOrigin: string } };
let onHash: (() => void)[];
let onResize: (() => void)[];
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

function setup(over: { slow?: boolean; rideCourseId?: string } = {}) {
  const drawn: number[] = [];
  const clips: unknown[] = [];
  const frameHooks = new Set<() => void>();
  const garageFrame = { x: 1.875, z: 0, yaw: Math.PI, speed: 0, act: 'wait', chase: 0, exitDoor: false };
  const ride = {
    onCanvasCleared: undefined as (() => void) | undefined,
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
    doorWarp: () => 'matrix3d(zoom)',
    // Le même objet tant que la caméra du garage ne bouge pas (`GarageView.cameraFrame`).
    camera: { fov: 40, position: { x: 1.9, y: 1.6, z: 3 }, target: { x: 1.9, y: 1, z: -2 } },
    cameraFrame: () => view.camera,
  };
  const setCourse = vi.fn();
  const w = {
    rideViews: { view: ride, gaveUp: false, on: () => () => {}, start: () => {} },
    rideSession: { active: false },
    runActive: () => false,
    runLive: () => undefined,
    home: { selectedCourseId: () => 'boucle' },
    rideCourseId: () => over.rideCourseId ?? 'boucle',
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
  canvas = { style: { transform: '', transformOrigin: '' } };
  section = { hidden: true, classes, classList: { add: (c) => void classes.add(c), remove: (c) => void classes.delete(c) }, querySelector: () => canvas };
  onHash = [];
  onResize = [];
  vi.stubGlobal('document', { querySelector: () => section });
  vi.stubGlobal('addEventListener', (type: string, cb: () => void) => void (type === 'hashchange' ? onHash.push(cb) : type === 'resize' && !onResize.includes(cb) && onResize.push(cb)));
  vi.stubGlobal('removeEventListener', (type: string, cb: () => void) => void (type === 'resize' && (onResize = onResize.filter((c) => c !== cb))));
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

  it('ouverte : le départ du parcours choisi est dessiné une fois, puis rien ne bouge tant que la sortie ne commence pas', async () => {
    const t = setup();
    t.door.setVisible(true);
    await settle();
    expect(t.setCourse).toHaveBeenCalledWith('boucle');
    expect(t.view.setPortal).toHaveBeenLastCalledWith('open');
    expect(t.drawn.length).toBe(1);
    run(3000);
    expect(t.drawn.length).toBe(1);
  });

  it('un groupe attendu sur un autre parcours : la porte ouvre sur le sien, sans charger d’abord celui de l’accueil', async () => {
    const t = setup({ rideCourseId: 'col' });
    t.door.setVisible(true);
    await settle();
    expect(t.setCourse.mock.calls).toEqual([['col']]);
  });

  it('il marche dans le garage : rien n’est redessiné derrière la porte', async () => {
    const t = setup();
    t.door.setVisible(true);
    await settle();
    t.drawn.length = 0;
    t.garageRuns(1000);
    expect(t.drawn.length).toBe(0);
  });

  it('la fenêtre change de taille : la route est redessinée une fois, dans la nouvelle ouverture', async () => {
    const t = setup();
    t.door.setVisible(true);
    await settle();
    t.drawn.length = 0;
    for (const cb of onResize) cb();
    for (const cb of onResize) cb(); // une rafale de tailles : une seule image
    run(100);
    expect(t.drawn.length).toBe(1);
  });

  it('le canevas de la route est effacé sans que la fenêtre bouge (un pixel d’arrondi) : elle est redessinée une fois', async () => {
    const t = setup();
    t.door.setVisible(true);
    await settle();
    t.drawn.length = 0;
    t.ride.onCanvasCleared?.();
    run(100);
    expect(t.drawn.length).toBe(1);
  });

  it('le cadrage du garage change (taille de l’écran) : une image, puis rien', async () => {
    const t = setup();
    t.door.setVisible(true);
    await settle();
    t.drawn.length = 0;
    t.view.camera = { ...t.view.camera };
    t.garageRuns(500);
    expect(t.drawn.length).toBe(1);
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

  it('caméra de près ou en chemin (vestiaire, vitrine) : le cadrage qui glisse ne redessine rien, puis une image au retour', async () => {
    const t = setup();
    t.door.setVisible(true);
    await settle();
    t.drawn.length = 0;
    t.view.zoomed = true;
    for (let k = 0; k < 90; k++) {
      t.view.camera = { ...t.view.camera }; // un nouveau cadrage à chaque image du glissement
      t.garageRuns(1000 / 60);
    }
    expect(t.drawn.length).toBe(0);
    // Sans redessin, l'image est déformée pour rester dans la porte.
    expect(canvas.style.transform).toBe('matrix3d(zoom)');
    t.view.zoomed = false;
    t.garageRuns(500);
    expect(t.drawn.length).toBe(1);
    expect(canvas.style.transform).toBe('');
  });

  it('rendu logiciel : le monde est dessiné une fois, sans boucle ; un départ redessine à chaque image du garage', async () => {
    const t = setup({ slow: true });
    t.door.setVisible(true);
    await settle();
    run(500);
    expect(t.drawn.length).toBe(1);
    t.garageRuns(500);
    expect(t.drawn.length).toBe(1);
    t.garageFrame.exitDoor = true;
    t.garageRuns(100);
    expect(t.drawn.length).toBeGreaterThan(5);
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

});
