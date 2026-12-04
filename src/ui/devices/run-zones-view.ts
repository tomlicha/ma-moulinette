import { hrScale, type HrScale } from '../../domain/hr/hr-zones';
import { formatPace, parsePace } from '../../domain/run/pace';
import { paceZoneRanges } from '../../domain/run/pace-zones';
import { THRESHOLD_PACE_LIMITS } from '../../domain/run/runner-params';
import { clampValue } from '../../domain/sim/rider-limits';

/** Pas du réglage de l'allure au seuil, en secondes par kilomètre. */
const PACE_STEP_S = 5;
/** Cinq zones cardiaques quand le coureur n'en a pas encore. */
const DEFAULT_CEILINGS = 4;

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
      <div class="run-zones-head"><span class="home-kicker">Course à pied</span><h2 id="run-zones-title">Zones de course</h2></div>
      <div class="run-zones-cols">
        <section aria-label="Zones d’allure">
          <h3>Allure au seuil</h3>
          <div class="rider-stepper">
            <button type="button" data-step="1" aria-label="Seuil plus lent">−</button>
            <div class="rider-stepper-val"><input type="text" data-r="pace" inputmode="decimal" autocomplete="off" aria-label="Allure au seuil, minutes et secondes par kilomètre"><span>/km</span></div>
            <button type="button" data-step="-1" aria-label="Seuil plus rapide">+</button>
          </div>
          <ul class="rider-zones" data-r="paceZones"></ul>
        </section>
        <section aria-label="Zones cardiaques">
          <h3>Fréquence cardiaque</h3>
          <ul class="run-zones-heart" data-r="heart"></ul>
          <button type="button" class="secondary" data-r="import">Importer…</button>
        </section>
      </div>
      <p class="note" data-r="error" role="alert"></p>
      <div class="row">
        <button type="button" class="secondary" data-r="close">Annuler</button>
        <button type="submit" data-r="save">Enregistrer</button>
      </div>
    </form>`;
  document.body.append(dialog);
  const q = <T extends HTMLElement = HTMLElement>(k: string) => dialog.querySelector<T>(`[data-r="${k}"]`)!;
  const pace = q<HTMLInputElement>('pace');
  const save = q<HTMLButtonElement>('save');
  let threshold = 0;
  let heartChanged = false;

  const ceilings = () => [...dialog.querySelectorAll<HTMLInputElement>('[data-r="heart"] input')];

  /** Les zones cardiaques saisies : `undefined` si tout est vide, `null` si la saisie ne fait pas une échelle. */
  function typedHeart(): HrScale | undefined | null {
    const raw = ceilings().map((i) => i.value.trim());
    if (raw.every((v) => !v)) return undefined;
    return hrScale(raw.map(Number)) ?? null;
  }

  function check() {
    const bad = typedHeart() === null;
    save.disabled = bad;
    q('error').textContent = bad ? 'Zones cardiaques : remplis chaque plafond, de plus en plus haut (30 à 250 bpm).' : '';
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
        const range = z.slowestSPerKm === undefined
          ? `plus lent que ${formatPace(z.fastestSPerKm!)}`
          : z.fastestSPerKm === undefined ? `${formatPace(z.slowestSPerKm)} et plus vite` : `${formatPace(z.slowestSPerKm)} – ${formatPace(z.fastestSPerKm)}`;
        li.innerHTML = `<i class="${z.id}"></i><span>${z.id.toUpperCase()} · ${z.name}</span><b>${range}</b>`;
        return li;
      }),
    );
  }

  function setPace(value: number) {
    threshold = clampValue(value, THRESHOLD_PACE_LIMITS.min, THRESHOLD_PACE_LIMITS.max, threshold);
    showPace();
  }

  function showHeart(scale: HrScale | undefined) {
    const count = scale?.length ?? DEFAULT_CEILINGS;
    q('heart').replaceChildren(
      ...Array.from({ length: count + 1 }, (_, i) => {
        const li = document.createElement('li');
        const from = i === 0 ? '' : '<em data-from></em> à ';
        li.innerHTML = i < count
          ? `<span>Z${i + 1}</span>${i === 0 ? 'jusqu’à ' : from}<input type="text" inputmode="numeric" maxlength="3" autocomplete="off" aria-label="Plafond de la zone ${i + 1}, en battements par minute"> bpm`
          : `<span>Z${i + 1}</span><em data-from></em> bpm et plus`;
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
