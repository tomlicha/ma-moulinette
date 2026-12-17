import { describe, expect, it, vi } from 'vitest';
import { WardrobePreload } from './wardrobe-preload';

function setup(over: { canRun?: boolean; open?: boolean; shoot?: () => Promise<void> } = {}) {
  let idle: (() => void) | undefined;
  const deps = {
    whenIdle: vi.fn((run: () => void) => void (idle = run)),
    canRun: vi.fn(() => over.canRun ?? true),
    shoot: vi.fn(over.shoot ?? (() => Promise.resolve())),
    isOpen: vi.fn(() => over.open ?? false),
    release: vi.fn(),
  };
  const flush = async () => {
    idle?.();
    for (let i = 0; i < 10; i++) await Promise.resolve();
  };
  return { preload: new WardrobePreload(deps), deps, flush };
}

describe('le vestiaire préparé d’avance', () => {
  it('au calme, il fait les photos puis rend le studio', async () => {
    const t = setup();
    t.preload.start();
    expect(t.deps.shoot).not.toHaveBeenCalled(); // pas avant que la page soit libre
    await t.flush();
    expect(t.deps.shoot).toHaveBeenCalledTimes(1);
    expect(t.deps.release).toHaveBeenCalledTimes(1);
  });

  it('au chargement du garage (now), il n’attend pas le calme, et la suite au calme ne refait rien', async () => {
    const t = setup();
    await t.preload.now();
    expect(t.deps.shoot).toHaveBeenCalledTimes(1);
    expect(t.deps.release).toHaveBeenCalledTimes(1);
    t.preload.start();
    await t.flush();
    expect(t.deps.shoot).toHaveBeenCalledTimes(1);
  });

  it('une seule fois par chargement de la page', async () => {
    const t = setup();
    t.preload.start();
    t.preload.start();
    await t.flush();
    t.preload.start(); // un garage rebâti au retour de la sortie
    expect(t.deps.whenIdle).toHaveBeenCalledTimes(1);
  });

  it('vestiaire ouvert entre-temps : le studio lui reste', async () => {
    const t = setup({ open: true });
    t.preload.start();
    await t.flush();
    expect(t.deps.shoot).toHaveBeenCalled();
    expect(t.deps.release).not.toHaveBeenCalled();
  });

  it('pas maintenant (départ, accueil caché, rendu logiciel) : rien, et ça se retentera au prochain garage', async () => {
    const t = setup({ canRun: false });
    t.preload.start();
    await t.flush();
    expect(t.deps.shoot).not.toHaveBeenCalled();
    expect(t.deps.release).not.toHaveBeenCalled();
    t.preload.start();
    expect(t.deps.whenIdle).toHaveBeenCalledTimes(2);
  });

  it('une photo ratée ne casse rien : le studio est rendu quand même', async () => {
    const t = setup({ shoot: () => Promise.reject(new Error('moteur perdu')) });
    t.preload.start();
    await t.flush();
    expect(t.deps.release).toHaveBeenCalledTimes(1);
  });
});
