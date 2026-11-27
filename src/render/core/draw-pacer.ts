/**
 * Cadence du dessin de la vue 3D. Sans intervalle, chaque image est dessinée. Avec un intervalle (réservé aux scénarios de
 * bout en bout, dont les machines n'ont pas de GPU : une image y coûte des secondes pendant lesquelles la page ne répond
 * pas), la scène n'est redessinée que de loin en loin. Tout le reste de l'image (caméra, coureurs, noms) continue.
 */
export class DrawPacer {
  private last = -Infinity;

  constructor(private readonly everyMs = 0) {}

  /** Le canevas ne montre plus rien de valable (écran rouvert, taille changée) : la prochaine image se dessine. */
  invalidate(): void {
    this.last = -Infinity;
  }

  /** Faut-il dessiner l'image de l'instant `nowMs` ? */
  due(nowMs: number): boolean {
    if (this.everyMs > 0 && nowMs - this.last < this.everyMs) return false;
    this.last = nowMs;
    return true;
  }
}
