import { describe, expect, it, vi } from 'vitest';
import { DrawPacer } from './core/draw-pacer';
import { RideView } from './ride-view';

const render = vi.hoisted(() => vi.fn());
vi.mock('./core/single-matrix-pass', async (original) => ({ ...(await original<object>()), renderWithSingleMatrixPass: render }));

/** La vue sans moteur de rendu : seulement ce que `drawDeparture` touche. */
function view(everyMs: number) {
  const noop = () => {};
  const v = {
    pacer: new DrawPacer(everyMs),
    renderer: {
      getPixelRatio: () => 2,
      setPixelRatio: noop,
      setScissor: vi.fn(),
      setScissorTest: vi.fn(),
      domElement: { dataset: {}, getBoundingClientRect: () => ({ left: 0, top: 0 }) },
    },
    cancelled: 0,
    showFigure: noop,
    camera: { near: 1, fov: 50, userData: {}, position: { set: noop }, lookAt: noop, updateProjectionMatrix: noop, updateMatrixWorld: noop },
    scene: {},
    sky: { position: { copy: noop } },
    p: { x: 0, y: 0, z: 0, set: noop },
    figure: 'ride',
    rider: { group: { position: { set: noop }, lookAt: noop }, animate: noop },
    othersSource: () => [],
    traffic: { update: () => ({}), holdSelf: vi.fn() },
    others: { place: noop },
    leader: { object: { visible: true } },
    shownDistance: { reset: noop },
    journey: { pointAt: () => ({}) },
    mood: 'day',
    world: { setRide: noop, update: noop, weather: noop },
  };
  return v;
}

const frame = {
  rider: { position: { x: 0, y: 0, z: 0 }, heading: 0, visible: true, cadenceRpm: 0, speedMs: 0, grounded: 1 },
  camera: { position: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 1 }, fovDeg: 50, near: 1 },
};

const draw = (v: ReturnType<typeof view>) => RideView.prototype.drawDeparture.call(v as unknown as RideView, frame, 1 / 60);

describe('drawDeparture', () => {
  it('dessine chaque image chez le cycliste', () => {
    render.mockClear();
    const v = view(0);
    for (let i = 0; i < 3; i++) draw(v);
    expect(render).toHaveBeenCalledTimes(3);
    expect(v.leader.object.visible).toBe(false); // pas de couronne au départ du garage
    expect(v.traffic.holdSelf).toHaveBeenCalledTimes(3); // l'avatar est tenu dans sa voie : il ne saute pas ensuite
  });

  it('ne dessine que l’ouverture demandée, et rend tout le canevas à la fin', () => {
    const v = view(0);
    RideView.prototype.drawDeparture.call(v as unknown as RideView, frame, 1 / 60, { x: 4, y: 8, w: 20, h: 30 });
    expect(v.renderer.setScissor).toHaveBeenLastCalledWith(4, 8, 20, 30);
    expect(v.renderer.setScissorTest).toHaveBeenLastCalledWith(true);
    RideView.prototype.endDeparture.call(v as unknown as RideView);
    expect(v.renderer.setScissorTest).toHaveBeenLastCalledWith(false);
  });

  it('respecte la cadence des scénarios de bout en bout (une image sans GPU bloque la page des secondes)', () => {
    render.mockClear();
    const v = view(30_000);
    for (let i = 0; i < 3; i++) draw(v);
    expect(render).toHaveBeenCalledTimes(1);
  });
});

describe('resize', () => {
  /** La vue réduite à ce que `resize` touche : un canevas affiché à la taille `css`. */
  function sized(css: { w: number; h: number }) {
    const v = {
      pacer: new DrawPacer(0),
      canvas: { clientWidth: css.w, clientHeight: css.h },
      size: { w: 857, h: 331 },
      renderer: { setSize: vi.fn() },
      camera: { aspect: 1, updateProjectionMatrix: () => {} },
      onCanvasCleared: vi.fn(),
    };
    (RideView.prototype as unknown as { resize(this: unknown): void }).resize.call(v);
    return v;
  }

  it('prévient que le canevas est effacé quand sa taille change, d’un pixel même', () => {
    expect(sized({ w: 858, h: 331 }).onCanvasCleared).toHaveBeenCalledTimes(1);
  });

  it('ne prévient pas quand la taille est la même : rien n’est effacé', () => {
    expect(sized({ w: 857, h: 331 }).onCanvasCleared).not.toHaveBeenCalled();
  });
});

describe('dispose', () => {
  it('efface les noms et le chevron : une vue perdue ne laisse rien à l’écran', () => {
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.stubGlobal('removeEventListener', () => {});
    const noop = () => {};
    const v = {
      disposed: false,
      fill: { stop: noop },
      raf: 0,
      resizeObserver: { disconnect: noop },
      others: { dispose: noop },
      leader: { dispose: noop },
      renderer: { dispose: noop },
      onTags: vi.fn(),
      onLeader: vi.fn(),
    };
    RideView.prototype.dispose.call(v as unknown as RideView);
    expect(v.onTags).toHaveBeenCalledWith([]);
    expect(v.onLeader).toHaveBeenCalledWith(undefined);
    vi.unstubAllGlobals();
  });
});
