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
    renderer: { getPixelRatio: () => 2, setPixelRatio: noop },
    camera: { near: 1, fov: 50, position: { set: noop }, lookAt: noop, updateProjectionMatrix: noop, updateMatrixWorld: noop },
    scene: {},
    sky: { position: { copy: noop } },
    p: { x: 0, y: 0, z: 0, set: noop },
    figure: 'ride',
    rider: { group: { position: { set: noop }, lookAt: noop }, animate: noop },
    othersSource: () => [],
    traffic: { update: () => ({}) },
    others: { place: noop },
    journey: { pointAt: () => ({}) },
    mood: 'day',
    world: { setRide: noop, update: noop },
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
  });

  it('respecte la cadence des scénarios de bout en bout (une image sans GPU bloque la page des secondes)', () => {
    render.mockClear();
    const v = view(30_000);
    for (let i = 0; i < 3; i++) draw(v);
    expect(render).toHaveBeenCalledTimes(1);
  });
});
