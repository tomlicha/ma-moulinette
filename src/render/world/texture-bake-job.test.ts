import { describe, expect, it, vi } from 'vitest';
import { drain } from '../../shared/util/background';
import { noiseMap } from '../core/noise-texture';
import { bakeNoise } from '../core/noise-texture';
import { releaseGroundWear, roadWearMap } from './ground-wear';
import { bakeTextureBytes } from './texture-bake';
import { type BakeWorker, TextureBakeJob } from './texture-bake-job';
import { ROAD_HALF } from './world-layout';

const request = { scale: 0.5, roadWidthM: 2 * ROAD_HALF } as const;

/** Un worker qui répond tout de suite avec le calcul fait sur place. */
function answering(): BakeWorker {
  const w: BakeWorker = {
    onmessage: null,
    onerror: null,
    postMessage: vi.fn((r) => queueMicrotask(() => w.onmessage?.({ data: bakeTextureBytes(r) }))),
    terminate: vi.fn(),
  };
  return w;
}

describe('TextureBakeJob', () => {
  it('sans worker (tests, vieux navigateur) : prête tout de suite, rien à installer, le monde calcule lui-même', async () => {
    const job = new TextureBakeJob(request, () => undefined);
    await job.settled;
    expect(job.install()).toBe(false);
  });

  it('un worker qui ne démarre pas, ou qui échoue, ne bloque rien', async () => {
    await new TextureBakeJob(request, () => {
      throw new Error('refusé');
    }).settled;
    const failing: BakeWorker = { onmessage: null, onerror: null, postMessage: () => queueMicrotask(() => failing.onerror?.({})), terminate: vi.fn() };
    const job = new TextureBakeJob(request, () => failing);
    await job.settled;
    expect(job.install()).toBe(false);
    expect(failing.terminate).toHaveBeenCalled();
  });

  it('installe les octets reçus à la place du calcul : le bruit et la route lisent ceux du worker', async () => {
    releaseGroundWear();
    const worker = answering();
    const job = new TextureBakeJob(request, () => worker);
    expect(worker.postMessage).toHaveBeenCalledWith(request);
    await job.settled;
    expect(job.install()).toBe(true);
    expect(job.install()).toBe(false); // une seule fois
    expect(worker.terminate).toHaveBeenCalled();
    const expected = bakeTextureBytes(request);
    expect(Buffer.from(roadWearMap().image.data as Uint8Array).equals(Buffer.from(expected.road))).toBe(true);
    expect(Buffer.from(noiseMap().image.data as Uint8Array).equals(Buffer.from(expected.noise))).toBe(true);
    // le monde, ensuite, ne recalcule rien
    expect(drain(bakeNoise())).toBeUndefined();
    releaseGroundWear();
  });
});
