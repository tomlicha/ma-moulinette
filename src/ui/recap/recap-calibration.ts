import { decimalMark, tr } from '../../shared/i18n/tr';
import type { RecapCalibration } from './recap';
import './recap-calibration.css';

/** Ce que la feuille d'étalonnage demande à l'écran qui la porte. */
export interface CalibrationSheetDeps {
  calibrate(distanceKm: number): Promise<RecapCalibration>;
  /** La course est corrigée : l'écran se redessine avec la nouvelle distance. */
  applied(result: Extract<RecapCalibration, { ok: true }>): void;
  /** La feuille vient de se refermer par un geste : le focus revient à son lien. */
  closed(): void;
}

export interface CalibrationSheet {
  open(distanceKm: number): void;
  /** Referme sans geste (le récapitulatif change ou l'envoi part) : le focus ne bouge pas. */
  close(): void;
}

// Gabarit statique, sans donnée de l'utilisateur. Chargé à part du récapitulatif : le lancement ne le paie pas.
const TEMPLATE = `
<form class="rc-calib" data-r="calib" hidden aria-labelledby="rc-calib-title">
  <h3 id="rc-calib-title">${tr('Étalonner la distance')}</h3>
  <p class="rc-calib-help">${tr('Tu connais la vraie distance (piste, boucle mesurée, affichage du tapis) ? Saisis-la : cette course est corrigée, et le coefficient est gardé dans ton profil pour tes prochaines courses.')}</p>
  <div class="rc-calib-row">
    <label for="rc-calib-km">${tr('Distance réelle')}</label>
    <input id="rc-calib-km" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" data-r="calibKm" />
    <span class="rc-calib-unit">km</span>
  </div>
  <p class="rc-calib-msg" data-r="calibMsg" role="alert"></p>
  <div class="rc-calib-actions">
    <button type="submit" class="rc-ghost" data-r="calibApply">${tr('Corriger la distance')}</button>
    <button type="button" class="rc-link" data-r="calibCancel">${tr('Annuler')}</button>
  </div>
</form>
`;

/**
 * La feuille d'étalonnage de fin de course (docs/design/course-a-pied.md) : posée sur la carte du récapitulatif, elle
 * demande la distance réellement courue et en rend la course corrigée. Affiche et signale ; le calcul est dans
 * `app/run-calibrator.ts`.
 */
export function createCalibrationSheet(card: HTMLElement, deps: CalibrationSheetDeps): CalibrationSheet {
  card.insertAdjacentHTML('beforeend', TEMPLATE);
  const form = card.querySelector<HTMLFormElement>('[data-r="calib"]')!;
  const km = form.querySelector<HTMLInputElement>('[data-r="calibKm"]')!;
  const msg = form.querySelector<HTMLElement>('[data-r="calibMsg"]')!;

  function close(byGesture = false) {
    if (form.hidden) return;
    form.hidden = true;
    if (byGesture) deps.closed();
  }

  form.querySelector('[data-r="calibCancel"]')!.addEventListener('click', () => close(true));
  form.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    close(true);
  });
  km.addEventListener('input', () => (msg.textContent = ''));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    void (async () => {
      const value = Number(km.value.trim().replace(',', '.'));
      if (!(value > 0) || !Number.isFinite(value)) {
        msg.textContent = tr('Saisis une distance en kilomètres, par exemple 5,02.');
        return;
      }
      const res = await deps.calibrate(value);
      if (!res.ok) {
        msg.textContent = res.message;
        return;
      }
      deps.applied(res);
      close(true);
    })();
  });

  return {
    open(distanceKm) {
      km.value = decimalMark(distanceKm.toFixed(2));
      msg.textContent = '';
      form.hidden = false;
      km.focus();
      km.select();
    },
    close: () => close(false),
  };
}
