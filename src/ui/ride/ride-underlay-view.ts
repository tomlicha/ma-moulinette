/** Ce que la vue touche de la section Sortie (un `HTMLElement` en vrai). */
export interface UnderlaySection {
  hidden: boolean;
  classList: { add(c: string): void; remove(c: string): void };
  querySelector(selector: '#view'): { style: { transform: string; transformOrigin: string } } | null;
}

/**
 * La route sous le garage pendant le départ (docs/superpowers/specs/2026-12-08-porte-sur-le-monde-design.md) : la section
 * Sortie s'affiche sous l'accueil, son canevas seul (`.ride-underlay`, home.css), sans changer d'écran. Au passage, le
 * routeur montre la Sortie pour de bon : `clear` ôte seulement la classe.
 */
export class RideUnderlayView {
  constructor(private readonly section: UnderlaySection = document.querySelector<HTMLElement>('[data-view="sortie"]')!) {}

  show(): void {
    this.section.classList.remove('ride-arriving');
    this.section.classList.add('ride-underlay');
  }

  hide(): void {
    this.warp(undefined);
    this.section.classList.remove('ride-underlay');
  }

  /** Déforme l'image de la route pour qu'elle reste dans la porte du garage ; `undefined` : telle que dessinée. */
  warp(transform: string | undefined): void {
    const view = this.section.querySelector('#view');
    if (!view) return;
    view.style.transformOrigin = '0 0';
    view.style.transform = transform ?? '';
  }

  /** Le passage : la section reste affichée (le routeur l'a montrée) ; son interface apparaît en fondu. */
  clear(): void {
    this.warp(undefined);
    this.section.classList.remove('ride-underlay');
    this.section.classList.add('ride-arriving');
  }
}
