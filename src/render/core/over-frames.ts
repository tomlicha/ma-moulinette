import type { Steps } from '../../shared/util/background';

/** Travail après chaque image, en ms : les étapes légères s'enchaînent jusque-là, une étape lourde a son image à elle. */
const PER_FRAME_MS = 4;

/** Rend la main jusqu'après la prochaine image. */
const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

/**
 * Déroule des étapes au rythme des images, pendant qu'une vue 3D tourne. `Background` ne convient pas ici : sa priorité
 * basse n'est plus servie quand toutes les images sont en retard, et le travail n'avançait jamais.
 */
export async function overFrames(steps: Steps, budgetMs = PER_FRAME_MS, frame: () => Promise<void> = nextFrame): Promise<void> {
  for (;;) {
    await frame();
    const start = performance.now();
    do {
      if (steps.next().done) return;
    } while (performance.now() - start < budgetMs);
  }
}
