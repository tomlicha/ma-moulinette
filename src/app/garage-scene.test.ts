import { describe, expect, it } from 'vitest';
import { GarageScene } from './garage-scene';

interface Fake {
  id: number;
  disposed: boolean;
  dispose(): void;
}

function setup(attach?: () => Promise<void>) {
  const log: string[] = [];
  const builds: { view: Fake; arrive: () => Promise<void>; fail: () => Promise<void> }[] = [];
  const flush = () => new Promise<void>((ok) => setTimeout(ok, 0));
  const scene = new GarageScene<Fake>({
    create: () =>
      new Promise<Fake>((ok, fail) => {
        const view: Fake = { id: builds.length + 1, disposed: false, dispose: () => ((view.disposed = true), log.push(`dispose ${view.id}`)) };
        builds.push({ view, arrive: () => (ok(view), flush()), fail: () => (fail(new Error('pas de GPU')), flush()) });
      }),
    attach: async (v) => {
      log.push(`attach ${v.id}`);
      await attach?.();
    },
    detach: () => log.push('detach'),
    shown: () => log.push('shown'),
    failed: () => log.push('failed'),
  });
  return { scene, log, builds, flush };
}

describe('GarageScene', () => {
  it('se construit une seule fois, puis se dit montrée', async () => {
    const { scene, log, builds } = setup();
    scene.load();
    scene.load();
    expect(builds).toHaveLength(1);
    await builds[0]!.arrive();
    expect(log).toEqual(['attach 1', 'shown']);
    expect(scene.view?.id).toBe(1);
  });

  it('en échec une fois branchée, elle est débranchée avant d’être détruite : plus rien ne la vise', async () => {
    const { scene, log, builds } = setup(async () => {
      throw new Error('pas de GPU');
    });
    scene.load();
    await builds[0]!.arrive();
    expect(log).toEqual(['attach 1', 'detach', 'dispose 1', 'failed']);
    expect(scene.view).toBeUndefined();
  });

  it('libérée, elle est détachée puis détruite, et se refait au retour', async () => {
    const { scene, log, builds } = setup();
    scene.load();
    await builds[0]!.arrive();
    log.length = 0;
    scene.release();
    expect(log).toEqual(['detach', 'dispose 1']);
    expect(scene.view).toBeUndefined();
    scene.load();
    await builds[1]!.arrive();
    expect(scene.view?.id).toBe(2);
  });

  it('libérée pendant sa construction, elle est détruite dès son arrivée sans être montrée', async () => {
    const { scene, log, builds } = setup();
    scene.load();
    scene.release();
    await builds[0]!.arrive();
    expect(log).toEqual(['detach', 'dispose 1']);
    expect(scene.view).toBeUndefined();
  });

  it('libérer deux fois, ou sans rien de chargé, ne fait rien', async () => {
    const { scene, log, builds } = setup();
    scene.release();
    expect(log).toEqual([]);
    scene.load();
    await builds[0]!.arrive();
    scene.release();
    scene.release();
    expect(log.filter((l) => l.startsWith('dispose'))).toEqual(['dispose 1']);
  });

  it('une construction ratée se dit, et ne se retente pas', async () => {
    const { scene, log, builds } = setup();
    scene.load();
    await builds[0]!.fail();
    expect(log).toEqual(['failed']);
    scene.load();
    expect(builds).toHaveLength(1);
  });
});
