/** Une image arrivée après ce délai est en retard pour 60 par seconde. */
const LATE_MS = 20;
/** Au-delà de cette part d'images en retard dans la fenêtre, la machine ne tient pas 60. */
const TOLERATED_LATE = 0.08;
const WINDOW_FRAMES = 120;
/** Images ignorées au départ et à chaque reprise (compilations, caches froids). */
const WARMUP_FRAMES = 60;
/** Cadence régulière : une image tous les 1/30 s, à 8 ms près pour tomber juste sur les rafraîchissements de l'écran. */
const HALF_MS = 1000 / 30;
const SLACK_MS = 8;
/** Une pause plus longue (onglet masqué) n'est pas une image lente. */
const GAP_MS = 1000;

/**
 * À quels rafraîchissements de l'écran la vue fabrique une image. Des images qui arrivent tantôt après 17 ms, tantôt
 * après 33 ou 50, se voient comme des à-coups, même à 45 par seconde en moyenne : une machine qui ne tient pas 60 passe à
 * 30 **réguliers**, et y reste : retenter 60 en route ramènerait les à-coups le temps de juger.
 */
export class FrameCadence {
  private half = false;
  private lastMs = -Infinity;
  private late: boolean[] = [];
  private warmup = WARMUP_FRAMES;

  /** La vue est à la cadence régulière de 30 images par seconde. */
  get halved(): boolean {
    return this.half;
  }

  /** La vue repart (écran rouvert) : la cadence reste, les mesures d'avant s'oublient. */
  reset(): void {
    this.lastMs = -Infinity;
    this.late = [];
    this.warmup = WARMUP_FRAMES;
  }

  /** Un rafraîchissement à l'instant `nowMs` : faut-il fabriquer une image ? */
  due(nowMs: number): boolean {
    const dt = nowMs - this.lastMs;
    if (this.half && dt < HALF_MS - SLACK_MS) return false;
    this.lastMs = nowMs;
    if (!this.half && dt <= GAP_MS) this.measure(dt);
    return true;
  }

  private measure(dt: number): void {
    if (this.warmup > 0) {
      this.warmup--;
      return;
    }
    this.late.push(dt > LATE_MS);
    if (this.late.length > WINDOW_FRAMES) this.late.shift();
    if (this.late.length < WINDOW_FRAMES || this.late.filter(Boolean).length <= WINDOW_FRAMES * TOLERATED_LATE) return;
    this.half = true;
  }
}
