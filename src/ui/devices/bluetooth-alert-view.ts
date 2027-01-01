import { tr } from '../../shared/i18n/tr';
import macPrivacy from '../../assets/bluetooth/mac-confidentialite.png';
import macSettings from '../../assets/bluetooth/mac-reglages.png';
import type { BluetoothGuide, GuideStep, StepPhoto } from '../../infra/sensors/ble/bluetooth-problem';
import { byId } from '../shared/dom';

/** Les captures et leur taille : la place est réservée avant le chargement. */
const PHOTOS: Record<StepPhoto, { src: string; width: number; height: number }> = {
  'mac-reglages': { src: macSettings, width: 554, height: 130 },
  'mac-confidentialite': { src: macPrivacy, width: 554, height: 85 },
};

/** L'image d'une étape : la capture quand on l'a, sinon le dessin. Décorative : la phrase dit tout. */
function picture({ art, photo }: GuideStep): Element {
  if (photo) return Object.assign(document.createElement('img'), { ...PHOTOS[photo], alt: '', className: 'bt-photo' });
  const drawing = document.createElement('span');
  // Chargés à la demande (budget du lancement) : la modale ne s'ouvre que sur un problème. Sans eux, la phrase suffit.
  void import('./bluetooth-art').then(
    ({ stepArt }) => (drawing.innerHTML = stepArt(art)), // dessins fixes du code, aucune donnée extérieure
    () => {},
  );
  return drawing;
}

/**
 * La modale « Bluetooth indisponible » de l'écran Appareils : une étape illustrée par colonne, le bouton qui ouvre les
 * réglages quand l'ordinateur le permet, l'adresse à copier sinon. Fermée par le coureur, elle revient quand le problème
 * est redit. Elle ne s'ouvre que lorsque son écran est affiché (`onScreen`) : ailleurs, elle bloquerait la page.
 */
export class BluetoothAlertView {
  private readonly dialog = byId<HTMLDialogElement>('bt-alert');
  private readonly settings = byId<HTMLAnchorElement>('bt-alert-settings');
  private readonly permission = byId<HTMLAnchorElement>('bt-alert-permission');
  private readonly copy = byId<HTMLButtonElement>('bt-alert-copy');
  private address = '';
  /** Il y a un problème à montrer, que le coureur n'a pas écarté. */
  private pending = false;
  private visibleScreen = false;

  constructor(recheck: () => void) {
    byId('bt-alert-retry').addEventListener('click', recheck);
    byId('bt-alert-close').addEventListener('click', () => this.dismiss());
    this.dialog.addEventListener('cancel', () => (this.pending = false)); // touche Échap
    this.copy.addEventListener('click', () => {
      navigator.clipboard.writeText(this.address).then(
        () => (this.copy.textContent = tr('Adresse copiée')),
        () => (this.copy.textContent = this.address), // presse-papiers refusé : l'adresse, à recopier
      );
    });
  }

  show(guide: BluetoothGuide | undefined): void {
    this.pending = !!guide;
    if (guide) this.fill(guide);
    this.apply();
  }

  /** L'écran Appareils est affiché, ou ne l'est plus. */
  onScreen(visible: boolean): void {
    this.visibleScreen = visible;
    this.apply();
  }

  private dismiss(): void {
    this.pending = false;
    this.apply();
  }

  private apply(): void {
    const wanted = this.pending && this.visibleScreen;
    if (wanted && !this.dialog.open) this.dialog.showModal();
    else if (!wanted && this.dialog.open) this.dialog.close();
  }

  private fill(guide: BluetoothGuide): void {
    byId('bt-alert-title').textContent = guide.title;
    byId('bt-alert-steps').replaceChildren(
      ...guide.steps.map((step) => {
        const li = document.createElement('li');
        const label = document.createElement('span');
        label.textContent = step.text;
        li.append(picture(step), label);
        return li;
      }),
    );
    this.settings.hidden = !guide.settingsUrl;
    if (guide.settingsUrl) this.settings.href = guide.settingsUrl;
    this.permission.hidden = !guide.permissionUrl;
    if (guide.permissionUrl) this.permission.href = guide.permissionUrl;
    this.address = guide.copyAddress ?? '';
    this.copy.hidden = !guide.copyAddress;
    this.copy.textContent = tr('Copier l’adresse du réglage');
  }
}
