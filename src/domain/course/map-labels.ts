/** Un rectangle de la carte, en px. */
export interface LabelBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Une place possible pour une étiquette : sa boîte, et ce qu'il faut pour l'écrire là. */
export interface LabelSpot<T> {
  box: LabelBox;
  at: T;
}

/** Taille des cases de l'index des points de tracé, en px. */
const CELL_PX = 40;
/** Coût d'un point de tracé sous une étiquette, et d'un px² recouvrant une autre étiquette. */
const ROUTE_COST = 4;
const OVERLAP_COST = 1;
/** Coût d'une place qui sort du cadre, et de chaque rang dans l'ordre de préférence. */
const OUTSIDE_COST = 10_000;
const RANK_COST = 1.5;

/**
 * Place les textes de la carte sans qu'ils tombent sur les routes ni les uns sur les autres : pour chaque étiquette, on
 * essaie ses places possibles (dans l'ordre de préférence) et on garde celle qui recouvre le moins de tracé et de textes
 * déjà posés. Les points de tracé sont rangés dans une grille, pour ne compter que ceux des cases voisines.
 */
export class LabelPlacer {
  private readonly cells = new Map<string, { x: number; y: number }[]>();
  private readonly placed: LabelBox[] = [];

  /**
   * @param route points du tracé dessiné, en px (assez serrés pour qu'aucun trait ne passe entre deux)
   * @param frame la zone où les textes doivent tenir
   * @param marginPx demi-largeur du trait : un point plus près que ça d'une boîte la recouvre
   */
  constructor(
    route: readonly { x: number; y: number }[],
    private readonly frame: LabelBox,
    private readonly marginPx: number,
  ) {
    for (const p of route) {
      const key = this.key(Math.floor(p.x / CELL_PX), Math.floor(p.y / CELL_PX));
      const list = this.cells.get(key);
      if (list) list.push(p);
      else this.cells.set(key, [p]);
    }
  }

  /** Réserve une zone déjà dessinée (pastille d'un carrefour, repère kilométrique) : les étiquettes l'évitent. */
  block(box: LabelBox): void {
    this.placed.push(box);
  }

  /** La meilleure des places proposées (la première à coût égal), désormais réservée. */
  place<T>(spots: readonly LabelSpot<T>[]): LabelSpot<T> {
    let best = spots[0]!;
    let bestCost = Infinity;
    spots.forEach((s, rank) => {
      const cost = this.cost(s.box) + rank * RANK_COST;
      if (cost < bestCost) [best, bestCost] = [s, cost];
    });
    this.placed.push(best.box);
    return best;
  }

  /** Ce que coûterait une étiquette dans `box` : tracé recouvert, textes recouverts, sortie du cadre. */
  cost(box: LabelBox): number {
    const f = this.frame;
    let cost = box.x0 < f.x0 || box.y0 < f.y0 || box.x1 > f.x1 || box.y1 > f.y1 ? OUTSIDE_COST : 0;
    const m = this.marginPx;
    for (let i = Math.floor((box.x0 - m) / CELL_PX); i <= Math.floor((box.x1 + m) / CELL_PX); i++) {
      for (let j = Math.floor((box.y0 - m) / CELL_PX); j <= Math.floor((box.y1 + m) / CELL_PX); j++) {
        for (const p of this.cells.get(this.key(i, j)) ?? []) {
          if (p.x >= box.x0 - m && p.x <= box.x1 + m && p.y >= box.y0 - m && p.y <= box.y1 + m) cost += ROUTE_COST;
        }
      }
    }
    for (const o of this.placed) {
      const w = Math.min(box.x1, o.x1) - Math.max(box.x0, o.x0);
      const h = Math.min(box.y1, o.y1) - Math.max(box.y0, o.y0);
      if (w > 0 && h > 0) cost += w * h * OVERLAP_COST;
    }
    return cost;
  }

  private key(i: number, j: number): string {
    return `${i},${j}`;
  }
}
