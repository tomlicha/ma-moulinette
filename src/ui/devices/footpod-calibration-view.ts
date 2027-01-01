import { decimalMark } from '../../shared/i18n/tr';
import { boundedFactor, calibrationFromPaces, NO_CALIBRATION } from '../../domain/run/calibration';
import { formatPace, parsePace } from '../../domain/run/pace';
import './footpod-calibration.css';

const written = (f: number) => decimalMark(f.toFixed(3));

export interface FootpodCalibrationDialog {
  open(name: string, factor: number): void;
}

/**
 * La fenêtre « Étalonner le capteur » : le coureur donne deux allures du même moment (celle affichée ici, celle de sa
 * référence) ou tape directement le coefficient. Elle affiche et signale (`save`), la règle est au domaine.
 */
export function createFootpodCalibrationDialog(save: (name: string, factor: number) => void): FootpodCalibrationDialog {
  const dialog = document.createElement('dialog');
  dialog.id = 'footpod-calibration';
  dialog.className = 'rider-dialog name-dialog';
  dialog.setAttribute('aria-labelledby', 'footpod-calibration-title');
  dialog.innerHTML = `
    <form class="rider-card name-card calibration-card" method="dialog">
      <div><span class="home-kicker" data-c="name"></span><h2 id="footpod-calibration-title">Étalonner le capteur</h2></div>
      <p class="note">Cours à allure stable, puis recopie les deux allures du même moment.</p>
      <div class="calibration-paces">
        <label>Affichée ici<input data-c="shown" inputmode="decimal" placeholder="5:18" autocomplete="off"></label>
        <label>Tapis ou référence<input data-c="reference" inputmode="decimal" placeholder="5:00" autocomplete="off"></label>
      </div>
      <label>Coefficient<input data-c="factor" inputmode="decimal" autocomplete="off"></label>
      <p class="note" data-c="effect" role="status" aria-live="polite"></p>
      <div class="row">
        <button type="button" class="secondary" data-c="close">Annuler</button>
        <button type="button" class="secondary" data-c="none">Sans correction</button>
        <button type="submit" data-c="save">Enregistrer</button>
      </div>
    </form>`;
  document.body.append(dialog);
  const q = <T extends HTMLElement = HTMLInputElement>(k: string) => dialog.querySelector<T>(`[data-c="${k}"]`)!;
  const shown = q('shown');
  const reference = q('reference');
  const input = q('factor');
  const effect = q<HTMLElement>('effect');
  const saveBtn = q<HTMLButtonElement>('save');
  let name = '';
  let current = NO_CALIBRATION;

  const typed = () => boundedFactor(Number(input.value.trim().replace(',', '.')));

  function describe() {
    const f = typed();
    saveBtn.disabled = f === undefined;
    // À quoi ressemblera 5:00 /km mesuré brut : la correction se juge en allure, pas en coefficient.
    effect.textContent = f === undefined
      ? 'Coefficient attendu entre 0,800 et 1,200.'
      : f === NO_CALIBRATION ? 'La vitesse du capteur est prise telle quelle.' : `Un 5:00 /km du capteur comptera ${formatPace(300 / f)} /km.`;
  }

  function fromPaces() {
    const s = parsePace(shown.value);
    const r = parsePace(reference.value);
    if (s === undefined || r === undefined) return;
    const f = calibrationFromPaces(s, r, current);
    input.value = f === undefined ? '' : written(f);
    describe();
  }

  shown.addEventListener('input', fromPaces);
  reference.addEventListener('input', fromPaces);
  input.addEventListener('input', describe);
  q('close').addEventListener('click', () => dialog.close());
  q('none').addEventListener('click', () => {
    save(name, NO_CALIBRATION);
    dialog.close();
  });
  dialog.querySelector('form')!.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = typed();
    if (f === undefined) return;
    save(name, f);
    dialog.close();
  });

  return {
    open(device, factor) {
      name = device;
      current = factor;
      q<HTMLElement>('name').textContent = device;
      shown.value = reference.value = '';
      input.value = written(factor);
      describe();
      dialog.showModal();
    },
  };
}
