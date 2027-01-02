export interface DialogLifeDeps {
  dialog: { readonly open: boolean; showModal(): void; close(): void };
  /** Le panneau de l'écran est ouvert ou non : le reste de la page ne se cache que pour un panneau vraiment ouvert. */
  mark(open: boolean): void;
  /** Range ce que l'écran occupait. */
  tidy(): void;
}

/**
 * L'ouverture et la fermeture d'une boîte de dialogue : rangée une fois à chaque fermeture. L'évènement « close » du
 * navigateur vient plus tard, parfois après une réouverture (page lente) : il ne referme alors rien.
 */
export class DialogLife {
  private live = false;

  constructor(private readonly deps: DialogLifeDeps) {}

  show(): void {
    this.live = true;
    this.deps.mark(true);
    if (!this.deps.dialog.open) this.deps.dialog.showModal();
  }

  /** Ferme et range tout de suite, sans attendre l'évènement. */
  shut(): void {
    if (this.deps.dialog.open) this.deps.dialog.close();
    this.settle();
  }

  /** L'évènement « close » (Échap) : sans effet si c'est déjà rangé, ou rouvert entre-temps. */
  settle(): void {
    if (!this.live || this.deps.dialog.open) return;
    this.live = false;
    this.deps.mark(false);
    this.deps.tidy();
  }
}
