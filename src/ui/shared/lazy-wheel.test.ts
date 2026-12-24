import { describe, expect, it, vi } from 'vitest';
import { lazyWheel } from './lazy-wheel';
import type { WheelRequest } from './wheel-picker';

const flush = () => new Promise((r) => setTimeout(r));
const request = { title: 'FTP', unit: 'W', min: 50, max: 600, value: 230, onPick: () => {} } satisfies WheelRequest;
const dialog = {} as HTMLDialogElement;

function setup(failures = 0) {
  const open = vi.fn();
  const setupWheel = vi.fn(() => ({ open }));
  let left = failures;
  const load = vi.fn(() => (left-- > 0 ? Promise.reject(new Error('hors ligne')) : Promise.resolve({ setupWheel })));
  let atRest: () => void = () => {};
  const log = vi.fn();
  const wheel = lazyWheel(dialog, log, load, (run) => (atRest = run));
  return { wheel, open, setupWheel, load, log, atRest: () => atRest() };
}

describe('lazyWheel', () => {
  it('rien au lancement ; au repos, les roulettes se chargent, et s’ouvrent ensuite', async () => {
    const s = setup();
    expect(s.load).not.toHaveBeenCalled();
    s.atRest();
    await flush();
    s.wheel.open(request);
    s.wheel.open(request);
    await flush();
    expect(s.load).toHaveBeenCalledTimes(1);
    expect(s.setupWheel).toHaveBeenCalledTimes(1);
    expect(s.open).toHaveBeenCalledTimes(2);
    expect(s.open).toHaveBeenCalledWith(request);
  });

  it('demandées avant le repos, elles s’ouvrent dès qu’elles sont là', async () => {
    const s = setup();
    s.wheel.open(request);
    await flush();
    expect(s.open).toHaveBeenCalledWith(request);
  });

  it('un chargement raté se dit, et l’appui suivant réessaie', async () => {
    const s = setup(1);
    s.wheel.open(request);
    await flush();
    expect(s.log).toHaveBeenCalledWith(expect.stringContaining('hors ligne'));
    s.wheel.open(request);
    await flush();
    expect(s.open).toHaveBeenCalledTimes(1);
  });
});
