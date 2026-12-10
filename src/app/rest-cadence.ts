/** Au repos, la route derrière la porte : 30 images par seconde. */
export const REST_INTERVAL_MS = 1000 / 30;
/** Jamais moins de 5 images par seconde : le monde reste vivant. */
export const REST_INTERVAL_MAX_MS = 200;
/** Des images d'écran plus espacées que ça, plusieurs fois de suite : l'appareil peine. */
const SLOW_FRAME_MS = 50;
const SLOW_FRAMES = 6;
/** Les images d'écran tombent à quelques ms près. */
const SLACK_MS = 2;

/** Quand redessiner la route au repos (docs/superpowers/specs/2026-12-09-porte-monde-vivant-design.md). */
export class RestCadence {
  private interval = REST_INTERVAL_MS;
  private seen: number | undefined;
  private last = -Infinity;
  private slow = 0;

  /** Une image d'écran passe à `nowMs` : faut-il dessiner ? */
  due(nowMs: number): boolean {
    const gap = this.seen === undefined ? 0 : nowMs - this.seen;
    this.seen = nowMs;
    this.slow = gap > SLOW_FRAME_MS ? this.slow + 1 : 0;
    if (this.slow >= SLOW_FRAMES) {
      this.interval = Math.min(REST_INTERVAL_MAX_MS, this.interval * 2);
      this.slow = 0;
    }
    if (nowMs - this.last < this.interval - SLACK_MS) return false;
    this.last = nowMs;
    return true;
  }

  /** Dessinée au rythme du garage : la prochaine au repos attend son tour. */
  drew(nowMs: number): void {
    this.last = nowMs;
  }
}
