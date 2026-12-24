/**
 * Ombres d'un appareil à la peine, en deux paliers. La résolution dynamique ne soulage que la puce graphique ; un appareil
 * dont le processeur limite reste lent au plancher (relevé du 18 décembre 2026 : 4 cœurs, 20 images par seconde à densité
 * 0,5 comme à 1). Module sans three.js.
 *
 * - `reduced` : les autres coureurs ne projettent plus d'ombre et la carte d'ombre est divisée par deux
 *   (`sun-shadow.ts`). Après quinze secondes dont plus d'un quart des images au-delà de 40 ms, quelle que soit la
 *   résolution : en groupe, chaque coureur est redessiné dans les ombres.
 * - `off` : plus d'ombres, le décor n'est dessiné qu'une fois (un quart de calcul en moins environ). Ensuite, au plancher
 *   de résolution, plus d'un quart des images d'une minute entière au-delà de 40 ms. L'appareil s'en souvient une semaine
 *   puis réessaie les ombres (une batterie faible ou un autre programme ont pu peser).
 *
 * Pas d'aller-retour pendant une sortie. L'allègement n'est pas retenu d'un lancement à l'autre : un groupe n'est pas là à
 * chaque fois.
 */

export type ShadowLevel = 'full' | 'reduced' | 'off';

export const SHADOW_MEMORY_KEY = 'mm.shadows';

const REDUCE_WINDOW_MS = 15_000;
const DROP_WINDOW_MS = 60_000;
const SLOW_MS = 40;
const SLOW_SHARE = 0.25;
/** Un trou plus long (onglet masqué, page figée) n'est pas une image lente. */
const GAP_MS = 1000;
const REMEMBER_MS = 7 * 86_400_000;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const defaultStore = (): Store | undefined => {
  try {
    return localStorage;
  } catch {
    return undefined; // stockage refusé : on réapprend à chaque sortie
  }
};

export class ShadowRelief {
  private current: ShadowLevel;
  private elapsed = 0;
  private frames = 0;
  private slow = 0;
  private readonly store: Store | undefined;
  private readonly now: () => number;

  constructor(opts: { store?: Store; now?: () => number } = {}) {
    this.store = opts.store ?? defaultStore();
    this.now = opts.now ?? Date.now;
    this.current = this.remembered() ? 'off' : 'full';
  }

  get level(): ShadowLevel {
    return this.current;
  }

  /** Les ombres sont retirées. */
  get off(): boolean {
    return this.current === 'off';
  }

  /**
   * Une image de `dtMs` ; `atFloor` si baisser la résolution ne peut plus aider (plancher, ou processeur en cause),
   * `launching` tant que le décor se prépare. Renvoie le nouveau palier à l'image où il change, sinon `undefined`.
   */
  frame(dtMs: number, atFloor: boolean, launching = false): ShadowLevel | undefined {
    if (this.off) return undefined;
    const reducing = this.current === 'full';
    if (launching || dtMs > GAP_MS || (!reducing && !atFloor)) {
      this.restart();
      return undefined;
    }
    this.elapsed += dtMs;
    this.frames++;
    if (dtMs > SLOW_MS) this.slow++;
    if (this.elapsed < (reducing ? REDUCE_WINDOW_MS : DROP_WINDOW_MS)) return undefined;
    const struggling = this.slow > this.frames * SLOW_SHARE;
    this.restart();
    if (!struggling) return undefined;
    this.current = reducing ? 'reduced' : 'off';
    if (this.current === 'off') this.remember();
    return this.current;
  }

  private restart(): void {
    this.elapsed = this.frames = this.slow = 0;
  }

  private remembered(): boolean {
    try {
      const raw = JSON.parse(this.store?.getItem(SHADOW_MEMORY_KEY) ?? 'null') as { until?: unknown } | null;
      const until = raw?.until;
      // Une date plus lointaine que ce qu'on écrit ne vient pas de nous.
      return typeof until === 'number' && until > this.now() && until <= this.now() + REMEMBER_MS;
    } catch {
      return false;
    }
  }

  private remember(): void {
    try {
      this.store?.setItem(SHADOW_MEMORY_KEY, JSON.stringify({ until: this.now() + REMEMBER_MS }));
    } catch {
      // ignoré : au pire, l'appareil réapprend
    }
  }
}
