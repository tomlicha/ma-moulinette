/** Les panneaux que les objets du garage ouvrent : l'affiche, le placard, l'ordinateur. */
export type GaragePanel = 'courses' | 'locker' | 'computer';

const IDS: Record<GaragePanel, string> = { courses: 'home-courses', locker: 'garage-locker', computer: 'garage-computer' };

/**
 * Ouvre et ferme les panneaux du garage (docs/design/accueil-garage.md) : un seul à la fois, glissé depuis un bord, la
 * scène assombrie derrière ; le voile, la croix et Échap le ferment, et le focus revient à l'objet qui l'a ouvert.
 */
export class GaragePanelsView {
  private readonly panels = new Map<GaragePanel, HTMLElement>();
  private current: GaragePanel | undefined;
  private opener: HTMLElement | null = null;

  constructor(
    private readonly scrim: HTMLElement,
    private readonly onOpen: (panel: GaragePanel) => void = () => {},
    root: Document = document,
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
    if (this.current && this.current !== panel) this.panels.get(this.current)!.removeAttribute('data-open');
    this.current = panel;
    this.opener = opener ?? null;
    const el = this.panels.get(panel)!;
    el.setAttribute('data-open', '');
    this.scrim.setAttribute('data-open', '');
    this.onOpen(panel);
    // Le focus entre dans le panneau (sa croix), pour le clavier et les lecteurs d'écran.
    el.querySelector<HTMLElement>('.garage-panel-close')?.focus({ preventScroll: true });
  }

  close(): void {
    if (!this.current) return;
    this.panels.get(this.current)!.removeAttribute('data-open');
    this.scrim.removeAttribute('data-open');
    this.current = undefined;
    this.opener?.focus({ preventScroll: true });
    this.opener = null;
  }
}
