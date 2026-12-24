/**
 * Résolution dynamique : choisit la densité de pixels du canevas d'après le temps que prennent les images. Module sans
 * three.js (la vue lui donne les durées et applique ce qu'il décide), donc testable sans GPU.
 *
 * Le coût d'une image suit surtout le nombre de pixels (anticrénelage, ombres, brume, ciel calculés par pixel). Quand
 * les images tardent, baisser la densité d'un cran allège le travail du GPU dans la même proportion, pour une image un
 * peu plus douce ; dès que les 30 images par seconde sont de nouveau tenues, on remonte. Objectif du projet : 30 images par seconde
 * stables (ENF-01).
 *
 * Règles pour ne pas osciller (chaque changement réalloue les tampons de l'image) :
 * - on regarde le 95e centile des durées sur une fenêtre, pas la moyenne : un téléphone qui saccade par à-coups est lent ;
 * - un délai minimal entre deux changements ;
 * - on remonte après quelques secondes à l'aise, sans attendre : la netteté revient dès que les 30 sont tenus ;
 * - une densité qui vient d'être trop lourde est interdite un moment (sinon on y retournerait toutes les 25 s) ; et
 *   l'interdiction double à chaque échec sur la même densité (30 s, 1 min, 2… jusqu'à 16 min) : un appareil qui ne la
 *   tient pas la retente de moins en moins souvent (relevé sur un Android : 1,25 → 1 → 1,25 → 1…, une réallocation des
 *   tampons et trois secondes d'images lentes à chaque tour) ;
 * - ce que l'appareil a appris se garde d'une sortie à l'autre (`GovernorMemory`) : la densité qui a tenu, et les densités
 *   en échec avec leur interdiction (en heure murale). Une sortie ne recommence pas par retenter ce qui a déjà échoué ;
 * - une remontée est un seul saut vers la densité qui a déjà tenu (une réallocation des tampons, pas quatre).
 *
 * - le lancement (`graceMs`) ne compte pas : le décor se prépare encore, les images tardent sur n'importe quelle machine.
 *   La densité baisse tout de même, mais sans interdiction, et revient d'un saut ;
 * - une densité qui a tenu longtemps à l'aise efface ses échecs passés ;
 * - si, descendu jusqu'au plancher, l'appareil n'a pas gagné au moins un dixième sur la durée moyenne des images, ce ne sont
 *   pas les pixels qui le limitent mais le processeur (relevé du 19 décembre 2026, Pixel 9 : images/s = 1000 / temps de
 *   calcul, et quinze changements de netteté en dix minutes pour rien). La densité d'avant la baisse revient d'un saut, sans
 *   être comptée comme un échec, et on ne rebaisse plus pendant cette sortie : `limited` le dit, pour que les ombres, qui
 *   pèsent sur le processeur, soient retirées à la place. Le lancement ne juge pas : le décor se prépare, tout est lent.
 *
 * Aucun plafond n'est posé d'office : la qualité de départ est la densité de l'écran, c'est l'appareil qui dit jusqu'où.
 */

/** Ce que le régulateur retient d'une sortie à l'autre. */
export interface GovernorMemory {
  /** Densité maximale de l'écran quand la mémoire a été faite : un autre écran (ou une autre qualité) l'oublie. */
  max: number;
  /** La plus haute densité qui a tenu un long moment à l'aise (0 : aucune encore prouvée). */
  held: number;
  /** Densités qu'il a fallu quitter, combien de fois, et jusqu'à quand elles sont interdites (ms, heure murale). */
  fails: Array<{ level: number; count: number; until: number }>;
}

export interface GovernorOptions {
  /** Densité de repos, en pixels par pixel CSS : le plafond. */
  max: number;
  /**
   * Plancher (défaut : 1, ou `max` s'il est plus bas ; la vue donne 0,5 sur ordinateur, voir `minPixelRatioFor`). Sous un pixel par point, l'image d'un téléphone devient floue
   * (0,75 sur un Pixel 9 : moins d'un tiers de sa définition en largeur), pour un gain que l'on voit moins que le flou.
   */
  min?: number;
  /** Écart d'un cran, par défaut 0,25. */
  step?: number;
  /** Au-dessus de cette durée au 95e centile (ms), on baisse. Défaut 40 : sous 25 images par seconde. */
  slowMs?: number;
  /**
   * Sous cette durée au 95e centile (ms), l'image est « à l'aise ». Défaut 35 : chaque image est à l'heure à 30 par seconde.
   * La vue n'interroge le régulateur qu'à cette cadence (`FrameCadence`), où aucune image ne dure moins de 33 ms : avec
   * l'ancien seuil de 22 ms, la résolution baissait sans jamais remonter (relevé du 18 décembre 2026, GP de Montréal).
   */
  fastMs?: number;
  /** Nombre d'images de la fenêtre. Défaut 90 (3 s à 30 images par seconde). */
  windowFrames?: number;
  /** Délai minimal entre deux changements (ms). Défaut 5 000. */
  cooldownMs?: number;
  /** Durée à l'aise avant de remonter d'un cran (ms). Défaut 5 000. */
  calmMs?: number;
  /** Durée pendant laquelle une densité jugée trop lourde reste interdite (ms). Défaut 30 000, doublée à chaque nouvel échec. */
  banMs?: number;
  /** Plafond de l'interdiction après doublements (ms). Défaut 16 minutes. */
  maxBanMs?: number;
  /** Ce que l'appareil a appris lors des sorties précédentes ; ignoré s'il vient d'un autre écran. */
  memory?: GovernorMemory;
  /** Appelé quand la mémoire change (densité qui tient, échec) : à ranger où l'on veut, sans en dépendre ici. */
  remember?: (memory: GovernorMemory) => void;
  /** Heure murale (ms) quand l'horloge des images vaut 0 : `Date.now() - performance.now()`. Défaut 0 (les tests). */
  epochOffsetMs?: number;
  /** Images ignorées au départ et à chaque reprise : compilation des shaders, caches froids. Défaut 60. */
  warmupFrames?: number;
  /** Durée du lancement (au départ et à chaque `startAt`) pendant laquelle une baisse n'est pas retenue (ms). Défaut 0. */
  graceMs?: number;
  /** Durée à l'aise après laquelle les échecs d'une densité s'oublient (ms). Défaut 120 000. */
  provenMs?: number;
}

/** Une pause plus longue que ceci (onglet masqué, page figée) n'est pas une image lente : la fenêtre repart. */
const GAP_MS = 1000;
/** Évaluation au plus toutes les 500 ms : inutile de trier la fenêtre à chaque image. */
const EVAL_EVERY_MS = 500;
/** Gain minimal sur la durée moyenne des images pour dire que la baisse de densité a servi (un dixième). */
const MIN_GAIN = 0.1;

/** Une série de baisses qui se suivent : d'où l'on est parti, ce que durait l'image, et l'état des interdictions avant. */
interface Descent {
  from: number;
  meanMs: number;
  held: number;
  failures: Array<[number, { count: number; until: number }]>;
}

export class ResolutionGovernor {
  private current: number;
  private readonly min: number;
  private readonly step: number;
  private readonly slowMs: number;
  private readonly fastMs: number;
  private readonly windowFrames: number;
  private readonly cooldownMs: number;
  private readonly calmMs: number;
  private readonly banMs: number;
  private readonly maxBanMs: number;
  private readonly warmupFrames: number;
  private times: number[] = [];
  private warmup: number;
  private lastEval = -Infinity;
  private lastChange = -Infinity;
  private calmSince: number | undefined;
  private readonly graceMs: number;
  private readonly provenMs: number;
  /** Reste du lancement, en temps d'images (ms). */
  private graceLeft: number;
  /** La densité d'avant les baisses du lancement : on y revient d'un saut. */
  private beforeLaunch = 0;
  /** La plus haute densité qui a tenu un long moment à l'aise (0 : aucune connue). */
  private held = 0;
  /** Les densités qu'il a fallu quitter : combien de fois, et jusqu'à quand elles sont interdites (heure murale). */
  private readonly failures = new Map<number, { count: number; until: number }>();
  /** La série de baisses en cours (hors lancement), pour juger au plancher si baisser a servi. */
  private descent: Descent | undefined;
  /** Baisser n'a rien gagné : le processeur limite, pas les pixels. Vaut pour la sortie (`startAt` le réessaie). */
  private cpuBound = false;

  constructor(private readonly o: GovernorOptions) {
    this.current = o.max;
    this.min = Math.min(o.max, o.min ?? 1);
    this.step = o.step ?? 0.25;
    this.slowMs = o.slowMs ?? 40;
    this.fastMs = o.fastMs ?? 35;
    this.windowFrames = o.windowFrames ?? 90;
    this.cooldownMs = o.cooldownMs ?? 5000;
    this.calmMs = o.calmMs ?? 5000;
    this.banMs = o.banMs ?? 30_000;
    this.maxBanMs = o.maxBanMs ?? 32 * this.banMs;
    this.warmupFrames = o.warmupFrames ?? 60;
    this.warmup = this.warmupFrames;
    this.graceMs = o.graceMs ?? 0;
    this.provenMs = o.provenMs ?? 120_000;
    this.graceLeft = this.graceMs;
    // La mémoire d'un autre écran n'est pas la nôtre.
    if (o.memory && o.memory.max === o.max) {
      this.held = Math.min(o.max, o.memory.held);
      for (const f of o.memory.fails) this.failures.set(f.level, { count: f.count, until: f.until });
      // On part de ce qui a tenu, sans redescendre palier par palier depuis le maximum : chaque palier est une
      // réallocation des tampons et des images lentes. Les remontées retentent le reste, au rythme des interdictions.
      this.current = Math.max(this.min, Math.min(o.max, this.held || o.max, this.ceiling(Date.now() - (o.epochOffsetMs ?? 0))));
    }
  }

  /** Densité de pixels actuelle. */
  get ratio(): number {
    return this.current;
  }

  /** La résolution ne peut plus baisser. */
  get atFloor(): boolean {
    return this.current <= this.min;
  }

  /**
   * Baisser la densité ne peut plus aider : plancher atteint, ou processeur en cause. Jamais pendant le lancement, où les
   * images tardent sur n'importe quelle machine. C'est le moment de soulager le processeur autrement (ombres).
   */
  get limited(): boolean {
    return this.graceLeft <= 0 && (this.atFloor || this.cpuBound);
  }

  /** Le lancement n'est pas fini : le décor se prépare, les durées ne disent rien de la machine. */
  get launching(): boolean {
    return this.graceLeft > 0;
  }

  /** Repart de la densité `ratio` (bornée), comme une vue qui reprend : après le départ du garage, dessiné en 1:1. */
  startAt(ratio: number): void {
    this.current = Math.min(this.o.max, Math.max(this.min, ratio));
    this.graceLeft = this.graceMs;
    this.beforeLaunch = 0;
    this.descent = undefined;
    this.cpuBound = false;
    this.reset();
  }

  /** La vue repart (écran masqué puis rouvert) : les durées d'avant ne disent rien de l'état présent. */
  reset(): void {
    this.times = [];
    this.calmSince = undefined;
    this.warmup = this.warmupFrames;
  }

  /**
   * Une image de plus : `dtMs` depuis la précédente, `nowMs` l'horloge. `canLower` faux à 60 images par seconde : la
   * cadence y cède d'abord, seule la netteté remonte. Renvoie la nouvelle densité si elle change, sinon `undefined`.
   */
  frame(dtMs: number, nowMs: number, canLower = true): number | undefined {
    if (!(dtMs > 0)) return undefined;
    if (dtMs > GAP_MS) {
      this.reset();
      return undefined;
    }
    this.graceLeft -= dtMs;
    if (this.warmup > 0) {
      this.warmup--;
      return undefined;
    }
    this.times.push(dtMs);
    if (this.times.length > this.windowFrames) this.times.shift();
    if (this.times.length < this.windowFrames || nowMs - this.lastEval < EVAL_EVERY_MS) return undefined;
    this.lastEval = nowMs;

    const sorted = [...this.times].sort((a, b) => a - b);
    const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]!;
    const settled = nowMs - this.lastChange >= this.cooldownMs;

    if (p95 > this.slowMs) {
      this.calmSince = undefined;
      if (this.cpuBound) return undefined;
      if (canLower && this.current <= this.min && this.graceLeft <= 0 && this.descent && this.noGain(sorted)) {
        return this.giveBack(nowMs);
      }
      if (canLower && settled && this.current > this.min) return this.change(Math.max(this.min, this.current - this.step), nowMs, true);
      return undefined;
    }
    if (p95 < this.fastMs) {
      this.calmSince ??= nowMs;
      const calmFor = nowMs - this.calmSince;
      if (calmFor < this.calmMs) return undefined;
      this.remember(this.current); // tenue à l'aise assez longtemps : l'appareil sait qu'elle passe
      if (calmFor >= this.provenMs && this.failures.delete(this.current)) this.save();
      const ceiling = this.ceiling(nowMs);
      if (!settled || this.current >= ceiling) return undefined;
      // Un seul saut vers ce qui a déjà tenu ; sinon un cran.
      const known = Math.max(this.held, this.beforeLaunch);
      const target = known > this.current + this.step ? Math.min(known, ceiling) : Math.min(ceiling, this.current + this.step);
      return this.change(target, nowMs, false);
    }
    this.calmSince = undefined; // entre les deux : on ne bouge pas
    return undefined;
  }

  /** Heure murale de l'instant `nowMs` de l'horloge des images. */
  private wall(nowMs: number): number {
    return nowMs + (this.o.epochOffsetMs ?? 0);
  }

  /** La plus haute densité permise maintenant : sous la plus basse des densités encore interdites. */
  private ceiling(nowMs: number): number {
    let top = this.o.max;
    for (const [level, f] of this.failures) if (f.until > this.wall(nowMs)) top = Math.min(top, level - this.step);
    return Math.max(this.min, top);
  }

  /** Retient `level` comme la plus haute densité qui tient, et le dit si c'est nouveau. */
  private remember(level: number): void {
    if (level <= this.held) return;
    this.held = level;
    this.save();
  }

  private save(): void {
    this.o.remember?.({
      max: this.o.max,
      held: this.held,
      fails: [...this.failures].map(([level, f]) => ({ level, count: f.count, until: f.until })),
    });
  }

  /** Descendu jusqu'au plancher, l'image dure-t-elle encore presque autant qu'avant la première baisse ? */
  private noGain(sorted: number[]): boolean {
    const mean = sorted.reduce((a, b) => a + b, 0) / sorted.length;
    return mean > this.descent!.meanMs * (1 - MIN_GAIN);
  }

  /** Les pixels ne limitent pas : on rend la netteté d'avant, sans que cette baisse compte comme un échec. */
  private giveBack(nowMs: number): number {
    const d = this.descent!;
    this.failures.clear();
    for (const [level, f] of d.failures) this.failures.set(level, f);
    this.held = d.held;
    this.save();
    this.cpuBound = true;
    return this.change(d.from, nowMs, false);
  }

  private change(next: number, nowMs: number, lowered: boolean): number {
    if (!lowered) this.descent = undefined;
    if (lowered && this.graceLeft > 0) {
      this.beforeLaunch = Math.max(this.beforeLaunch, this.current);
    } else if (lowered) {
      this.descent ??= {
        from: this.current,
        meanMs: this.times.reduce((a, b) => a + b, 0) / this.times.length,
        held: this.held,
        failures: [...this.failures].map(([level, f]) => [level, { ...f }]),
      };
      // La densité d'où l'on part était trop lourde : on ne la reprend pas de sitôt, et de moins en moins tôt.
      const count = (this.failures.get(this.current)?.count ?? 0) + 1;
      this.failures.set(this.current, { count, until: this.wall(nowMs) + Math.min(this.maxBanMs, this.banMs * 2 ** (count - 1)) });
      this.held = Math.min(this.held, next);
      this.beforeLaunch = 0;
      this.save();
    }
    this.current = next;
    this.lastChange = nowMs;
    this.times = [];
    this.calmSince = undefined;
    return next;
  }
}
