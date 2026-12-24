export interface GarageSceneDeps<V extends { dispose(): void }> {
  /** Construit la scène 3D (moteur, modèles). */
  create(): Promise<V>;
  /** La branche à l'écran ; la promesse se tient quand sa première image est affichée. */
  attach(view: V): Promise<void>;
  /** La débranche, avant sa destruction : plus rien ne doit la retenir. */
  detach(): void;
  /** La première image est à l'écran. */
  shown(): void;
  failed(error: unknown): void;
}

/**
 * La vie de la scène 3D du garage (docs/design/accueil-garage.md) : construite quand l'accueil la demande, détruite en
 * entier pendant la sortie, refaite au retour. Une scène libérée pendant sa construction est jetée à son arrivée.
 */
export class GarageScene<V extends { dispose(): void }> {
  private current: V | undefined;
  /** Numéro de la demande en cours : `release` périme la construction qui n'est pas arrivée. */
  private generation = 0;
  private wanted = false;
  private broken = false;

  constructor(private readonly deps: GarageSceneDeps<V>) {}

  get view(): V | undefined {
    return this.current;
  }

  load(): void {
    if (this.wanted || this.broken) return;
    this.wanted = true;
    void this.build(this.generation);
  }

  release(): void {
    if (!this.wanted) return;
    this.wanted = false;
    this.generation++;
    const view = this.current;
    this.current = undefined;
    if (!view) return;
    this.deps.detach();
    view.dispose();
  }

  private async build(generation: number): Promise<void> {
    try {
      const view = await this.deps.create();
      if (generation !== this.generation) return this.drop(view);
      this.current = view;
      await this.deps.attach(view);
      if (generation === this.generation) this.deps.shown();
    } catch (e) {
      if (generation !== this.generation) return;
      this.broken = true;
      this.wanted = false;
      // Déjà branchée, elle se débranche d'abord : sinon l'écran de l'ordinateur ou le vestiaire attendraient sa caméra.
      if (this.current) this.drop(this.current);
      this.current = undefined;
      this.deps.failed(e);
    }
  }

  private drop(view: V): void {
    this.deps.detach();
    view.dispose();
  }
}
