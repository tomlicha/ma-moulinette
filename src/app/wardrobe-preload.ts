export interface WardrobePreloadDeps {
  /** Quand la page n'a rien d'autre à faire (une fois le garage affiché et préparé). */
  whenIdle(run: () => void): void;
  /** L'appareil et l'écran s'y prêtent : garage affiché, rien d'ouvert, pas de départ, pas de rendu logiciel. */
  canRun(): boolean;
  /** Fait les photos des cases que le vestiaire montre à son ouverture ; se tient quand elles sont toutes faites ou ratées. */
  shoot(): Promise<void>;
  /** Le vestiaire est ouvert en ce moment. */
  isOpen(): boolean;
  /** Rend le studio des photos (les photos faites restent). */
  release(): void;
}

/**
 * Le vestiaire prêt avant qu'on l'ouvre (docs/performance.md) : une fois le garage à l'écran, au calme, les photos des cases
 * de son ouverture se font (ou se lisent du cache) et le studio est rendu. À l'ouverture, rien ne se prépare pendant que la
 * caméra glisse. Une fois par chargement de la page ; jamais si le vestiaire s'ouvre entre-temps (il a besoin du studio).
 */
export class WardrobePreload {
  private started = false;

  constructor(private readonly deps: WardrobePreloadDeps) {}

  /** Le garage est prêt. */
  start(): void {
    if (this.started) return;
    this.started = true;
    this.deps.whenIdle(() => void this.run());
  }

  /** Tout de suite, au chargement du garage : se tient quand les photos sont faites (ou impossibles). Le calme n'est plus attendu. */
  now(): Promise<void> {
    if (this.started) return Promise.resolve();
    this.started = true;
    return this.run();
  }

  private async run(): Promise<void> {
    if (!this.deps.canRun()) return void (this.started = false); // pas maintenant : au prochain garage prêt
    await this.deps.shoot().catch(() => {});
    if (!this.deps.isOpen()) this.deps.release();
  }
}
