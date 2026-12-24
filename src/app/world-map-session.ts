/** Ce que l'écran de la carte des parcours sait faire. */
export interface WorldMapScreen {
  open(highlighted: string, opener: HTMLElement | null): void;
  highlight(id: string): void;
  close(): void;
}

/** Ce que l'écran demande, d'un toucher ou du clavier. */
export interface WorldMapIntents {
  highlight(id: string): void;
  choose(): void;
  detail(): void;
  dismiss(): void;
}

interface Deps {
  /** Les parcours de la carte : ceux du sport du moment. */
  ids(): readonly string[];
  /** Le parcours retenu. */
  selected(): string;
  /** Faux pendant un départ vers la route : on ne change pas de parcours en partant. */
  canOpen(): boolean;
  choose(id: string): void;
  /** La carte détaillée (carrefours, altitudes, kilomètres) d'un parcours. */
  detail(id: string): void;
  /** La carte recouvre la scène du garage : inutile de la dessiner. */
  covered(on: boolean): void;
  /** Ferme la carte détaillée, si elle est ouverte par-dessus. */
  closeDetail(): void;
}

/**
 * La carte des parcours, côté application : regarder un parcours (mis en avant) ne le choisit pas ; « Choisir » le
 * retient et ferme ; fermer ne change rien.
 */
export class WorldMapSession implements WorldMapIntents {
  /** Le parcours mis en avant tant que la carte est ouverte. */
  private highlighted: string | undefined;

  constructor(
    private readonly screen: WorldMapScreen,
    private readonly deps: Deps,
  ) {}

  open(opener: HTMLElement | null): void {
    if (this.highlighted !== undefined || !this.deps.canOpen()) return;
    const saved = this.deps.selected();
    const ids = this.deps.ids();
    this.highlighted = ids.includes(saved) ? saved : ids[0]!;
    this.deps.covered(true);
    this.screen.open(this.highlighted, opener);
  }

  highlight(id: string): void {
    if (this.highlighted === undefined || id === this.highlighted || !this.deps.ids().includes(id)) return;
    this.highlighted = id;
    this.screen.highlight(id);
  }

  choose(): void {
    if (this.highlighted === undefined) return;
    const id = this.highlighted;
    this.dismiss();
    this.deps.choose(id);
  }

  detail(): void {
    if (this.highlighted !== undefined) this.deps.detail(this.highlighted);
  }

  dismiss(): void {
    if (this.highlighted === undefined) return;
    // Avant de fermer : la fermeture de la fenêtre redemande `dismiss`.
    this.highlighted = undefined;
    this.deps.closeDetail();
    this.screen.close();
    this.deps.covered(false);
  }
}
