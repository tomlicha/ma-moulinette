import type { ShiftControllersState } from '../../app/shift-controllers';

export interface ClickViewElements {
  connect: HTMLButtonElement;
  disconnect: HTMLButtonElement;
  status: HTMLElement;
}

export interface ClickViewActions {
  add(): void;
  disconnectAll(): void;
}

/** La manette Zwift Click dans le menu de la sortie : ses boutons et son état. Elle demande, composition/ relie. */
export class ClickView {
  constructor(
    private readonly el: ClickViewElements,
    actions: ClickViewActions,
    private readonly available: boolean,
  ) {
    el.connect.addEventListener('click', () => actions.add());
    el.disconnect.addEventListener('click', () => actions.disconnectAll());
  }

  render(s: ShiftControllersState): void {
    const { connect, disconnect, status } = this.el;
    connect.textContent = s.connected ? 'Ajouter la 2ᵉ manette' : 'Connecter un Zwift Click';
    connect.hidden = !s.canAdd;
    connect.disabled = !this.available || s.connecting;
    disconnect.hidden = !s.connected && !s.connecting;
    const battery = s.battery === undefined ? '' : ` · pile ${s.battery} %`;
    status.textContent = !this.available
      ? 'Ce navigateur n’a pas le Bluetooth.'
      : s.connecting
        ? 'Recherche de la manette… Appuie sur un de ses boutons pour la réveiller.'
        : s.error
          ? `Manette non connectée : ${s.error}.`
          : s.connected
            ? `${s.connected > 1 ? '2 manettes connectées' : 'Manette connectée'}${battery}`
            : 'Réveille la manette en appuyant sur un bouton, et ferme l’app Zwift.';
  }
}
