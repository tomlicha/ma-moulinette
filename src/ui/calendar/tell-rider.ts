/**
 * Où dire un refus au coureur : dans le panneau quand il est devant (même par-dessus le mur des sorties), sinon dans la
 * barre du mur, sinon dans le panneau qu'on ouvre.
 */
export function tellRider(text: string, to: { panel: { readonly isOpen: boolean; notice(text: string): void }; wall(text: string): boolean; openPanel(): void }): void {
  if (!to.panel.isOpen) {
    if (to.wall(text)) return;
    to.openPanel();
  }
  to.panel.notice(text);
}
