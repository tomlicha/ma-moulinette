/** Les panneaux que les objets du garage ouvrent : le matériel (vélo, chaussures), l'ordinateur, la penderie, la vitrine, la fiche du coureur ; et « Réglages », du menu. */
export type GaragePanel = 'settings' | 'gear' | 'computer' | 'wardrobe' | 'showcase' | 'rider';

const IDS: Record<GaragePanel, string> = { settings: 'garage-settings', gear: 'garage-gear', computer: 'garage-computer', wardrobe: 'garage-wardrobe', showcase: 'garage-showcase', rider: 'garage-rider' };

/**
 * Ouvre et ferme les panneaux du garage (docs/design/accueil-garage.md) : un seul à la fois, glissé depuis un bord, la
 * scène assombrie derrière ; le voile, la croix et Échap le ferment, et le focus revient à l'objet qui l'a ouvert. Un
 * panneau `data-scrimless` (le vestiaire, la fiche) laisse la scène claire : on y regarde le personnage.
 */
export class GaragePanelsView {
  private readonly panels = new Map<GaragePanel, HTMLElement>();
  private current: GaragePanel | undefined;
  private opener: HTMLElement | null = null;

  constructor(
    private readonly scrim: HTMLElement,
    private readonly onOpen: (panel: GaragePanel) => void = () => {},
    root: Document = document,
    private readonly onClose: (panel: GaragePanel) => void = () => {},
  ) {
    for (const [panel, id] of Object.entries(IDS) as [GaragePanel, string][]) {
      const el = root.getElementById(id)!;
      this.panels.set(panel, el);
      el.querySelectorAll('.garage-panel-close').forEach((b) => b.addEventListener('click', () => this.close()));
    }
    scrim.addEventListener('click', () => this.close());
    root.addEventListener('keydown', (e) => {
      // Échap dans une fenêtre ouverte depuis un panneau (Strava, Garmin…) ne ferme qu'elle.
      if (e.key === 'Escape' && this.current && !(e.target as Element | null)?.closest?.('dialog')) this.close();
    });
  }

  get open(): GaragePanel | undefined {
    return this.current;
  }

  show(panel: GaragePanel, opener?: HTMLElement | null): void {
    if (this.current && this.current !== panel) {
      this.panels.get(this.current)!.removeAttribute('data-open');
      this.onClose(this.current);
    }
    this.current = panel;
    this.opener = opener ?? null;
    const el = this.panels.get(panel)!;
    el.setAttribute('data-open', '');
    if (el.hasAttribute('data-scrimless')) this.scrim.removeAttribute('data-open');
    else this.scrim.setAttribute('data-open', '');
    this.onOpen(panel);
    // Le focus entre dans le panneau (sa croix), pour le clavier et les lecteurs d'écran.
    el.querySelector<HTMLElement>('.garage-panel-close')?.focus({ preventScroll: true });
  }

  close(): void {
    if (!this.current) return;
    const closed = this.current;
    this.panels.get(closed)!.removeAttribute('data-open');
    this.scrim.removeAttribute('data-open');
    this.current = undefined;
    this.onClose(closed);
    this.opener?.focus({ preventScroll: true });
    this.opener = null;
  }
}
