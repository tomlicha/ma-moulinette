import { tr } from '../../shared/i18n/tr';
import type { RideExport } from '../../app/ride-export';
import { setBlocked } from '../shared/blocked';

const NOTHING = tr('Rien à exporter pour l’instant : l’enregistrement démarre dès qu’un trainer connecté envoie des mesures.');

/**
 * « Exporter vers Garmin » du menu de la sortie : télécharge le fichier FIT et ouvre la page d'import de Garmin Connect
 * (app/garmin-export.ts). Même condition que « Exporter FIT » : il faut une sortie à exporter.
 */
export class GarminExportButton {
  constructor(private readonly exporter: RideExport, private readonly button: HTMLButtonElement, run: () => void) {
    exporter.on('changed', () => this.render());
    button.addEventListener('click', run);
    this.render();
  }

  private render(): void {
    const s = this.exporter.status();
    setBlocked(this.button, s.busy ? tr('Export en cours…') : s.samples === 0 && s.frozenSamples === undefined ? NOTHING : undefined);
  }
}
