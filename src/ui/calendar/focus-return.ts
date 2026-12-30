/** Un bouton à qui rendre le focus. */
export interface Focusable {
  readonly isConnected: boolean;
  readonly hidden: boolean;
  focus(options?: { preventScroll: boolean }): void;
}

/**
 * Rend le focus à qui a ouvert le mur des sorties. À sa fermeture la caméra n'est pas encore revenue : le bouton de la porte,
 * l'enseigne ou un nom sont encore cachés, et `focus()` n'y fait rien. On réessaie à chaque image (`retry`).
 */
export class FocusReturn {
  private target: Focusable | undefined;

  /** `left` : le mur qu'on quitte. WebKit y laisse un moment le focus sur un bouton déjà caché. */
  constructor(
    private readonly page: { readonly activeElement: unknown; readonly body: unknown },
    private readonly left: { contains(node: never): boolean },
  ) {}

  /** `opener` qui n'est plus là (enseigne retirée, nom redessiné) ou qui n'en était pas un : `fallback`. */
  want(opener: Focusable | undefined, fallback: Focusable): void {
    this.target = opener && opener !== this.page.body && opener.isConnected && !opener.hidden ? opener : fallback;
    this.retry();
  }

  retry(): void {
    const target = this.target;
    if (!target) return;
    const { activeElement, body } = this.page;
    if (activeElement && activeElement !== body && !this.left.contains(activeElement as never)) {
      this.target = undefined; // le focus est déjà posé, ici ou ailleurs
      return;
    }
    target.focus({ preventScroll: true });
    if (this.page.activeElement === target) this.target = undefined;
  }
}
