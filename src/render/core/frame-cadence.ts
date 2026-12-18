/** À 60 par seconde, une image arrivée après ce délai est en retard. */
const LATE_MS = 20;
/** À 30 par seconde, idem. */
const LATE_HALF_MS = 45;
/** Au-delà de cette part d'images en retard dans la fenêtre, la machine ne tient pas la cadence. */
const TOLERATED_LATE = 0.08;
const WINDOW_FRAMES = 120;
/** Images ignorées au départ et à chaque reprise (compilations, caches froids). */
const WARMUP_FRAMES = 60;
/** Images ignorées au début d'un essai à 60 : le temps que le rythme s'installe. */
const RETRY_WARMUP_FRAMES = 5;
/** Cadence régulière : une image tous les 1/30 s, à 8 ms près pour tomber juste sur les rafraîchissements de l'écran. */
const HALF_MS = 1000 / 30;
const SLACK_MS = 8;
/** Une pause plus longue (onglet masqué) n'est pas une image lente. */
const GAP_MS = 1000;
/** Au lancement (et à chaque reprise), le décor se prépare encore : un échec pendant ce temps ne compte pas. */
const LAUNCH_MS = 30_000;
/** À 30 bien tenus aussi longtemps, on peut réessayer 60 : à l'arrêt du cycliste, sinon après la patience. */
const CALM_MS = 20_000;
const PATIENCE_MS = 30_000;
/** Attente après un essai raté, doublée à chaque nouvel échec, jusqu'au plafond. */
const RETRY_WAIT_MS = 60_000;
const MAX_RETRY_WAIT_MS = 16 * 60_000;
/** À 60 tenus aussi longtemps, les essais ratés s'oublient. */
const PROVEN_MS = 120_000;

/**
 * À quels rafraîchissements de l'écran la vue fabrique une image. Des images qui arrivent tantôt après 17 ms, tantôt
 * après 33 ou 50, se voient comme des à-coups, même à 45 par seconde en moyenne : une machine qui ne tient pas 60 passe à
 * 30 **réguliers**. Elle retente 60 quand les 30 sont tenus un moment : l'essai s'arrête dès les premières images en
 * retard (moins d'une seconde d'à-coups), et les suivants s'espacent de plus en plus. Sans ce retour, un lancement
 * saccadé bridait la sortie entière, jusqu'au rechargement de la page.
 */
export class FrameCadence {
  private half = false;
  private lastMs = -Infinity;
  private late: boolean[] = [];
  private warmup = WARMUP_FRAMES;
  /** Essai à 60 en cours : il se juge sans attendre une fenêtre entière. */
  private retrying = false;
  private launchLeftMs = LAUNCH_MS;
  private failures = 0;
  private waitUntilMs = -Infinity;
  /** Depuis quand la cadence du moment est tenue. */
  private steadySince: number | undefined;

  /** La vue est à la cadence régulière de 30 images par seconde. */
  get halved(): boolean {
    return this.half;
  }

  /** La vue repart (écran rouvert) : la cadence reste, les mesures d'avant s'oublient, et un lancement recommence. */
  reset(): void {
    this.lastMs = -Infinity;
    this.launchLeftMs = LAUNCH_MS;
    this.forget(WARMUP_FRAMES);
  }

  /** Un rafraîchissement à l'instant `nowMs` (`paused` : cycliste à l'arrêt) : faut-il fabriquer une image ? */
  due(nowMs: number, paused = false): boolean {
    const dt = nowMs - this.lastMs;
    if (this.half && dt < HALF_MS - SLACK_MS) return false;
    this.lastMs = nowMs;
    if (dt <= GAP_MS) this.measure(dt, nowMs, paused);
    else this.steadySince = undefined;
    return true;
  }

  private measure(dt: number, nowMs: number, paused: boolean): void {
    this.launchLeftMs -= dt;
    if (this.warmup > 0) {
      this.warmup--;
      return;
    }
    this.late.push(dt > (this.half ? LATE_HALF_MS : LATE_MS));
    if (this.late.length > WINDOW_FRAMES) this.late.shift();
    const full = this.late.length >= WINDOW_FRAMES;
    const tooLate = this.late.filter(Boolean).length > WINDOW_FRAMES * TOLERATED_LATE;
    if (this.half) this.judgeHalf(tooLate, nowMs, paused);
    else this.judgeFull(tooLate, full, nowMs);
  }

  private judgeFull(tooLate: boolean, full: boolean, nowMs: number): void {
    if (tooLate && (full || this.retrying)) {
      this.half = true;
      if (this.launchLeftMs <= 0) {
        this.failures++;
        this.waitUntilMs = nowMs + Math.min(MAX_RETRY_WAIT_MS, RETRY_WAIT_MS * 2 ** (this.failures - 1));
      }
      this.forget(0);
      return;
    }
    if (!full) return;
    this.retrying = false;
    this.steadySince ??= nowMs;
    if (nowMs - this.steadySince >= PROVEN_MS) this.failures = 0;
  }

  private judgeHalf(tooLate: boolean, nowMs: number, paused: boolean): void {
    if (tooLate) {
      this.steadySince = undefined;
      return;
    }
    this.steadySince ??= nowMs;
    const calm = nowMs - this.steadySince;
    if (calm < CALM_MS || nowMs < this.waitUntilMs || (!paused && calm < CALM_MS + PATIENCE_MS)) return;
    this.half = false;
    this.forget(RETRY_WARMUP_FRAMES);
    this.retrying = true;
  }

  private forget(warmup: number): void {
    this.late = [];
    this.warmup = warmup;
    this.retrying = false;
    this.steadySince = undefined;
  }
}
