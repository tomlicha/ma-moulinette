import type { UpdateState } from './app-updater';

/**
 * Quand inviter en grand à passer à la nouvelle version : dès qu'elle attend, à un moment où l'on peut interrompre (l'accueil,
 * sans sortie en cours ni autre fenêtre ouverte). Répondu « Plus tard », elle ne revient plus avant le prochain lancement :
 * la pastille de l'accueil reste. Pendant le changement de version, elle suit l'état sans jamais se rouvrir d'elle-même.
 */
export class UpdateInvite {
  private postponed = false;

  constructor(
    private readonly deps: {
      state: () => UpdateState;
      /** L'accueil est à l'écran, rien n'est en cours et aucune autre fenêtre n'est ouverte. */
      canInterrupt: () => boolean;
      view: { readonly isOpen: boolean; show(): void; hide(): void; setBusy(busy: boolean): void };
    },
  ) {}

  /** À rappeler quand quelque chose a pu changer : la version, l'écran, une fenêtre fermée, la fin d'une sortie. */
  refresh(): void {
    const { state, canInterrupt, view } = this.deps;
    const now = state();
    view.setBusy(now === 'applying');
    if (view.isOpen) return;
    if (now === 'ready' && !this.postponed && canInterrupt()) view.show();
  }

  /** « Plus tard » (bouton ou Échap). */
  postpone(): void {
    this.postponed = true;
    this.deps.view.hide();
  }

  /** L'accueil n'est plus à l'écran : la fenêtre se retire, et reviendra avec lui. */
  leave(): void {
    this.deps.view.hide();
  }
}
