import { RunStartDetector, type StartSigns } from '../domain/run/start-detector';

/** Pas de la sonde, en ms. */
export const STRIDE_POLL_MS = 250;

export interface FirstStrideDeps {
  /** Ce que disent le tapis et le capteur de foulée en ce moment. */
  reading(): StartSigns;
  setInterval(cb: () => void, ms: number): unknown;
  clearInterval(id: unknown): void;
}

/**
 * La première foulée sur le tapis, avant toute course lancée : le départ du garage l'attend en course à pied
 * (docs/superpowers/specs/2026-12-08-garage-vers-sortie-design.md). Même jugement que le départ automatique de la course
 * (`RunStartDetector`) : marcher jusqu'au tapis n'en est pas une.
 */
export class FirstStride {
  constructor(private readonly deps: FirstStrideDeps) {}

  /** Prévient une fois, quand la course est partie ; rend l'arrêt de la sonde. */
  watch(cb: () => void): () => void {
    const detector = new RunStartDetector();
    let id: unknown;
    const stop = () => {
      if (id === undefined) return;
      this.deps.clearInterval(id);
      id = undefined;
    };
    id = this.deps.setInterval(() => {
      if (!detector.update(STRIDE_POLL_MS / 1000, this.deps.reading())) return;
      stop();
      cb();
    }, STRIDE_POLL_MS);
    return stop;
  }
}
