import { adoptNoise } from '../core/noise-texture';
import { adoptGroundWear } from './ground-wear';
import type { TextureBakeRequest, TextureBytes } from './texture-bake';

/** Ce qu'il faut d'un worker. */
export interface BakeWorker {
  onmessage: ((e: { data: TextureBytes }) => void) | null;
  onerror: ((e: unknown) => void) | null;
  postMessage(request: TextureBakeRequest): void;
  terminate(): void;
}

function defaultWorker(): BakeWorker | undefined {
  if (typeof Worker === 'undefined') return undefined;
  return new Worker(new URL('./texture-bake.worker.ts', import.meta.url), { type: 'module' }) as unknown as BakeWorker;
}

/**
 * Le calcul des textures du sol dans un worker, lancé dès que la vue se prépare et attendu avant le monde. Sans worker (tests,
 * navigateur qui n'en a pas) ou s'il échoue, `install` ne fait rien : le monde calcule ces textures lui-même, comme avant.
 */
export class TextureBakeJob {
  /** Réglée quand le worker a répondu ou échoué, jamais rejetée. */
  readonly settled: Promise<void>;
  private bytes: TextureBytes | undefined;

  constructor(
    private readonly request: TextureBakeRequest,
    make: () => BakeWorker | undefined = defaultWorker,
  ) {
    let worker: BakeWorker | undefined;
    try {
      worker = make();
    } catch {
      worker = undefined;
    }
    if (!worker) {
      this.settled = Promise.resolve();
      return;
    }
    const w = worker;
    this.settled = new Promise<void>((resolve) => {
      w.onmessage = (e) => {
        this.bytes = e.data;
        w.terminate();
        resolve();
      };
      w.onerror = () => {
        w.terminate();
        resolve();
      };
      try {
        w.postMessage(this.request);
      } catch {
        w.terminate();
        resolve();
      }
    });
  }

  /** Pose les textures reçues ; sans effet s'il n'y en a pas, ou si la page les a déjà. */
  install(): boolean {
    if (!this.bytes) return false;
    adoptNoise(this.bytes.noise, this.bytes.cube);
    adoptGroundWear(this.request.scale, this.bytes.road, this.bytes.ground);
    this.bytes = undefined;
    return true;
  }
}
