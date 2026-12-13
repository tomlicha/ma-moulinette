import type { Figure } from '../shared/figure';

/**
 * Le personnage porté (src/shared/figure.ts), suivi à chaque changement du vestiaire : on ne prévient que quand il change,
 * pas pour une pièce de tenue. Changer de modèle coûte un chargement ; repeindre, rien.
 */
export class FigureWatch {
  private last: Figure;

  constructor(
    private readonly read: () => Figure,
    private readonly apply: (figure: Figure) => void,
  ) {
    this.last = read();
  }

  get current(): Figure {
    return this.last;
  }

  /** Le vestiaire a changé : prévient si le personnage n'est plus le même. */
  check(): void {
    const figure = this.read();
    if (figure === this.last) return;
    this.last = figure;
    this.apply(figure);
  }
}
