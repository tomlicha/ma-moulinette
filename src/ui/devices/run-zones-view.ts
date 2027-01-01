import { tr } from '../../shared/i18n/tr';
import { DEFAULT_HR_CEILINGS, HR_SCALE_ERROR, typedHrScale, type HrScale } from '../../domain/hr/hr-zones';
import { formatPace, parsePace } from '../../domain/run/pace';
import { paceRangeText, paceZoneRanges } from '../../domain/run/pace-zones';
import { THRESHOLD_PACE_LIMITS } from '../../domain/run/runner-params';
import { clampValue } from '../../domain/sim/rider-limits';
import './run-zones.css';

/** Pas du réglage de l'allure au seuil, en secondes par kilomètre. */
const PACE_STEP_S = 5;

export interface RunZonesValues {
  thresholdPaceSPerKm: number;
  heart: HrScale | undefined;
}

export interface RunZonesIntents {
  /** `heartChanged` : le coureur a touché aux zones cardiaques (sinon leur provenance ne change pas). */
  save(values: RunZonesValues, heartChanged: boolean): void;
  /** Ouvrir l'import ; `done` rend les zones en place quand sa fenêtre se ferme. */
  importHeart(done: (heart: HrScale | undefined) => void): void;
}

export interface RunZonesScreen {
  open(values: RunZonesValues): void;
}

/**
 * L'écran « Zones de course » : l'allure au seuil et les zones d'allure qui en découlent, à côté des zones cardiaques
 * de course, saisies à la main ou importées. Rien n'est gardé avant « Enregistrer ».
 */
export function createRunZonesScreen(intents: RunZonesIntents): RunZonesScreen {
  const dialog = document.createElement('dialog');
  dialog.id = 'run-zones';
  dialog.className = 'rider-dialog name-dialog';
  dialog.setAttribute('aria-labelledby', 'run-zones-title');
  dialog.innerHTML = `
    <form class="rider-card name-card run-zones-card" method="dialog">
      <div class="run-zones-head"><span class="home-kicker">${tr('Course à pied')}</span><h2 id="run-zones-title">${tr('Zones de course')}</h2></div>
      <div class="run-zones-cols">
        <section aria-label="${tr('Zones d’allure')}">
          <h3>${tr('Allure au seuil')}</h3>
          <div class="rider-stepper">
            <button type="button" data-step="1" aria-label="${tr('Seuil plus lent')}">−</button>
            <div class="rider-stepper-val"><input type="text" data-r="pace" inputmode="decimal" autocomplete="off" aria-label="${tr('Allure au seuil, minutes et secondes par kilomètre')}"><span>${tr('/km')}</span></div>
            <button type="button" data-step="-1" aria-label="${tr('Seuil plus rapide')}">+</button>
          </div>
          <ul class="rider-zones" data-r="paceZones"></ul>
        </section>
        <section aria-label="${tr('Zones cardiaques')}">
          <h3>${tr('Fréquence cardiaque')}</h3>
          <ul class="run-zones-heart" data-r="heart"></ul>
          <button type="button" class="secondary" data-r="import">${tr('Importer…')}</button>
        </section>
      </div>
      <p class="note" data-r="error" role="alert"></p>
      <div class="row">
        <button type="button" class="secondary" data-r="close">${tr('Annuler')}</button>
        <button type="submit" data-r="save">${tr('Enregistrer')}</button>
      </div>
    </form>`;
  document.body.append(dialog);
  const q = <T extends HTMLElement = HTMLElement>(k: string) => dialog.querySelector<T>(`[data-r="${k}"]`)!;
  const pace = q<HTMLInputElement>('pace');
  const save = q<HTMLButtonElement>('save');
  let threshold = 0;
  let heartChanged = false;

  const ceilings = () => [...dialog.querySelectorAll<HTMLInputElement>('[data-r="heart"] input')];

  const typedHeart = () => typedHrScale(ceilings().map((i) => i.value));

  function check() {
    const bad = typedHeart() === null;
    save.disabled = bad;
    q('error').textContent = bad ? HR_SCALE_ERROR : '';
    // Chaque zone commence au battement qui suit le plafond de la précédente.
    const inputs = ceilings();
    dialog.querySelectorAll<HTMLElement>('[data-r="heart"] [data-from]').forEach((el, i) => {
      const below = Number(inputs[i]?.value);
      el.textContent = below ? `${below + 1}` : '…';
    });
  }

  function showPace() {
    pace.value = formatPace(threshold);
    q('paceZones').replaceChildren(
      ...paceZoneRanges(threshold).map((z) => {
        const li = document.createElement('li');
        li.innerHTML = `<i class="${z.id}"></i><span>${z.id.toUpperCase()} · ${z.name}</span><b>${paceRangeText(z)}</b>`;
        return li;
      }),
    );
  }

  function setPace(value: number) {
    threshold = clampValue(value, THRESHOLD_PACE_LIMITS.min, THRESHOLD_PACE_LIMITS.max, threshold);
    showPace();
  }

  function showHeart(scale: HrScale | undefined) {
    const count = scale?.length ?? DEFAULT_HR_CEILINGS;
    q('heart').replaceChildren(
      ...Array.from({ length: count + 1 }, (_, i) => {
        const li = document.createElement('li');
        const from = i === 0 ? '' : tr('<em data-from></em> à ');
        li.innerHTML = i < count
          ? `<span>Z${i + 1}</span>${i === 0 ? tr('jusqu’à ') : from}<input type="text" inputmode="numeric" maxlength="3" autocomplete="off" aria-label="${tr('Plafond de la zone {zone}, en battements par minute', { zone: i + 1 })}"> bpm`
          : `<span>Z${i + 1}</span><em data-from></em> ${tr('bpm et plus')}`;
        const input = li.querySelector('input');
        if (input) input.value = scale ? String(scale[i]) : '';
        return li;
      }),
    );
    check();
  }

  pace.addEventListener('change', () => setPace(parsePace(pace.value) ?? threshold));
  dialog.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b) =>
    b.addEventListener('click', () => setPace(threshold + Number(b.dataset.step) * PACE_STEP_S)),
  );
  q('heart').addEventListener('input', () => {
    heartChanged = true;
    check();
  });
  q('import').addEventListener('click', () =>
    intents.importHeart((scale) => {
      heartChanged = false;
      showHeart(scale);
    }),
  );
  q('close').addEventListener('click', () => dialog.close());
  dialog.querySelector('form')!.addEventListener('submit', (e) => {
    e.preventDefault();
    const heart = typedHeart();
    if (heart === null) return;
    // Entrée dans le champ d'allure : sa valeur compte même sans l'évènement `change`.
    setPace(parsePace(pace.value) ?? threshold);
    intents.save({ thresholdPaceSPerKm: threshold, heart }, heartChanged);
    dialog.close();
  });

  return {
    open(values) {
      threshold = values.thresholdPaceSPerKm;
      heartChanged = false;
      showPace();
      showHeart(values.heart);
      dialog.showModal();
    },
  };
}
