import type { BluetoothGuide } from '../../infra/sensors/ble/bluetooth-problem';
import { byId } from '../shared/dom';

/**
 * Le panneau « Bluetooth indisponible » de l'écran Appareils : quoi faire, le bouton qui ouvre les réglages quand
 * l'ordinateur le permet, l'adresse à copier sinon. Fermé par le coureur, il revient si le problème change.
 */
export class BluetoothAlertView {
  private readonly panel = byId('bt-alert');
  private readonly settings = byId<HTMLAnchorElement>('bt-alert-settings');
  private readonly copy = byId<HTMLButtonElement>('bt-alert-copy');
  private address = '';

  constructor(recheck: () => void) {
    byId('bt-alert-retry').addEventListener('click', recheck);
    byId('bt-alert-close').addEventListener('click', () => (this.panel.hidden = true));
    this.copy.addEventListener('click', () => {
      navigator.clipboard.writeText(this.address).then(
        () => (this.copy.textContent = 'Adresse copiée'),
        () => (this.copy.textContent = this.address), // presse-papiers refusé : l'adresse, à recopier
      );
    });
  }

  show(guide: BluetoothGuide | undefined): void {
    this.panel.hidden = !guide;
    if (!guide) return;
    byId('bt-alert-title').textContent = guide.title;
    byId('bt-alert-steps').replaceChildren(
      ...guide.steps.map((step) => {
        const li = document.createElement('li');
        li.textContent = step;
        return li;
      }),
    );
    this.settings.hidden = !guide.settingsUrl;
    if (guide.settingsUrl) this.settings.href = guide.settingsUrl;
    this.address = guide.copyAddress ?? '';
    this.copy.hidden = !guide.copyAddress;
    this.copy.textContent = 'Copier l’adresse du réglage';
  }
}
