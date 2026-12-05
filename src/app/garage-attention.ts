/** Ce que l'écran sait dire de ce qu'un objet du garage a ouvert (panneau, fenêtre). */
export interface OpenThings {
  anyOpen(): boolean;
  /** Prévenir à chaque changement ; rend de quoi arrêter. */
  watch(onChange: () => void): () => void;
}

/**
 * Suit ce qu'un objet touché a ouvert (docs/design/accueil-garage.md, « Les gestes du personnage ») : quand tout est
 * refermé, le personnage peut retourner à sa place. Une fenêtre chargée à part est attendue avant de guetter sa fermeture.
 * Ne regarde l'écran qu'entre ces deux moments.
 */
export class GarageAttention {
  private stop: (() => void) | undefined;
  private seen = false;

  constructor(
    private readonly things: OpenThings,
    private readonly onClosed: () => void,
  ) {}

  follow(): void {
    this.stop?.();
    this.seen = this.things.anyOpen();
    this.stop = this.things.watch(() => this.check());
  }

  private check(): void {
    if (this.things.anyOpen()) {
      this.seen = true;
      return;
    }
    if (!this.seen) return;
    this.stop?.();
    this.stop = undefined;
    this.onClosed();
  }
}
