/**
 * Retrait des ombres sur un appareil à la peine. La résolution dynamique ne soulage que la puce graphique ; un appareil dont
 * le processeur limite reste lent au plancher (relevé du 18 décembre 2026 : 4 cœurs, 20 images par seconde à densité 0,5
 * comme à 1). Sans ombres, le décor n'est dessiné qu'une fois : un quart de calcul en moins environ. Module sans three.js.
 *
 * À la peine : au plancher de résolution, plus d'un quart des images d'une minute entière au-delà de 40 ms. La minute évite
 * qu'un départ saccadé suffise. L'appareil s'en souvient une semaine puis réessaie les ombres (une batterie faible ou un
 * autre programme ont pu peser). Pas d'aller-retour pendant une sortie.
 */

export const SHADOW_MEMORY_KEY = 'mm.shadows';

const WINDOW_MS = 60_000;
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
  private dropped: boolean;
  private elapsed = 0;
  private frames = 0;
  private slow = 0;
  private readonly store: Store | undefined;
  private readonly now: () => number;

  constructor(opts: { store?: Store; now?: () => number } = {}) {
    this.store = opts.store ?? defaultStore();
    this.now = opts.now ?? Date.now;
    this.dropped = this.remembered();
  }

  /** Les ombres sont retirées. */
  get off(): boolean {
    return this.dropped;
  }

  /** Une image de `dtMs`, `atFloor` si baisser la résolution ne peut plus aider (plancher, ou processeur en cause). Vrai à l'image où les ombres sont retirées. */
  frame(dtMs: number, atFloor: boolean): boolean {
    if (this.dropped) return false;
    if (!atFloor || dtMs > GAP_MS) {
      this.restart();
      return false;
    }
    this.elapsed += dtMs;
    this.frames++;
    if (dtMs > SLOW_MS) this.slow++;
    if (this.elapsed < WINDOW_MS) return false;
    this.dropped = this.slow > this.frames * SLOW_SHARE;
    this.restart();
    if (this.dropped) this.remember();
    return this.dropped;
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
