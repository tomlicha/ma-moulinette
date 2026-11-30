/**
 * Quand redessiner un écran du décor (canevas recopié en texture) : seulement s'il est à l'image, assez près pour se
 * lire, et si ce qu'il montre a changé. Chaque nouvelle image de l'écran est une texture à envoyer au GPU ; un GPU
 * intégré la payait d'une image figée, deux fois par seconde, même à des kilomètres (tools/perf, 28 novembre 2026).
 */
export class ScreenRefresh {
  private shown = '';
  private seenAt = -Infinity;
  private near = false;

  constructor(
    /** Au-delà de cette distance à la caméra, l'écran ne se lit plus, en m. */
    private readonly readableM: number,
    /** L'écran compte comme à l'image s'il a été dessiné depuis moins que ceci, en s (le dessin peut sauter des images). */
    private readonly seenForS = 0.5,
  ) {}

  /** L'écran vient d'être dessiné à l'instant `nowS`, à `distanceM` de la caméra. */
  drawnAt(nowS: number, distanceM: number): void {
    this.seenAt = nowS;
    this.near = distanceM < this.readableM;
  }

  /** Ce qu'il montre a changé hors de son contrôle (nouveau tour) : le prochain passage le redessine. */
  invalidate(): void {
    this.shown = '';
  }

  /** Faut-il redessiner l'écran pour qu'il montre `content` à l'instant `nowS` ? Si oui, c'est compté comme fait. */
  due(content: string, nowS: number): boolean {
    if (content === this.shown || !this.near || nowS - this.seenAt >= this.seenForS) return false;
    this.shown = content;
    return true;
  }
}
