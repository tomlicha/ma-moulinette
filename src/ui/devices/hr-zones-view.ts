import { tr } from '../../shared/i18n/tr';
import { HR_SOURCE_NAME, hrZoneRanges, type HrOrigin, type HrSource, type HrZones } from '../../domain/hr/hr-zones';
import './hr-zones.css';

export interface HrZonesIntents {
  import(source: HrSource): void;
  /** Ouvrir l'autorisation chez la plateforme, dans le geste du toucher. */
  authorize(source: HrSource): void;
  clear(): void;
}

export interface HrZonesDialog {
  open(zones: HrZones | undefined, closed?: () => void): void;
  show(zones: HrZones | undefined): void;
  /** Un message, avec au besoin le bouton qui autorise la plateforme. */
  say(message: string, authorize?: HrSource): void;
  busy(on: boolean): void;
}

const FROM: Record<HrOrigin, string> = { intervals: tr('Importées d’intervals.icu'), strava: tr('Importées de Strava'), manual: tr('Saisies à la main') };

/** La fenêtre « Zones cardiaques » : celles qu'on a, sport par sport, et d'où les importer. */
export function createHrZonesDialog(intents: HrZonesIntents): HrZonesDialog {
  const dialog = document.createElement('dialog');
  dialog.id = 'hr-zones-dialog';
  dialog.className = 'rider-dialog name-dialog';
  dialog.setAttribute('aria-labelledby', 'hr-zones-title');
  dialog.innerHTML = `
    <form class="rider-card name-card hr-zones-card" method="dialog">
      <div><span class="home-kicker" data-z="source"></span><h2 id="hr-zones-title">${tr('Zones cardiaques')}</h2></div>
      <div data-z="table"></div>
      <div class="hr-zones-sources">
        <button type="button" data-source="intervals">${tr('Importer d’intervals.icu')}</button>
        <button type="button" data-source="strava">${tr('Importer de Strava')}</button>
      </div>
      <p class="note" data-z="status" role="status" aria-live="polite"></p>
      <div class="row">
        <button type="button" class="secondary" data-z="authorize" hidden>${tr('Autoriser')}</button>
        <button type="button" class="secondary" data-z="clear">${tr('Effacer')}</button>
        <button type="submit" class="secondary">${tr('Fermer')}</button>
      </div>
    </form>`;
  document.body.append(dialog);
  const q = <T extends HTMLElement = HTMLElement>(k: string) => dialog.querySelector<T>(`[data-z="${k}"]`)!;
  const sources = [...dialog.querySelectorAll<HTMLButtonElement>('[data-source]')];
  let pending: HrSource | undefined;

  sources.forEach((b) => b.addEventListener('click', () => intents.import(b.dataset.source as HrSource)));
  q('authorize').addEventListener('click', () => pending && intents.authorize(pending));
  q('clear').addEventListener('click', () => intents.clear());

  function row(head: string, cells: string[]): HTMLTableRowElement {
    const tr = document.createElement('tr');
    tr.append(
      Object.assign(document.createElement('th'), { textContent: head }),
      ...cells.map((c) => Object.assign(document.createElement('td'), { textContent: c })),
    );
    return tr;
  }

  const view: HrZonesDialog = {
    open(zones, closed) {
      if (closed) dialog.addEventListener('close', closed, { once: true });
      view.say('');
      view.show(zones);
      dialog.showModal();
    },
    show(zones) {
      q('source').textContent = zones ? FROM[zones.source] : tr('Aucune pour l’instant');
      q('clear').hidden = !zones;
      const table = document.createElement('table');
      const sports = [[tr('Course'), zones?.run], [tr('Vélo'), zones?.bike]] as const;
      const count = Math.max(0, ...sports.map(([, s]) => (s ? s.length + 1 : 0)));
      if (count) table.append(row('bpm', Array.from({ length: count }, (_, i) => `Z${i + 1}`)));
      for (const [name, scale] of sports) if (scale) table.append(row(name, hrZoneRanges(scale)));
      q('table').replaceChildren(table);
    },
    say(message, authorize) {
      pending = authorize;
      q('status').textContent = message;
      q('authorize').hidden = !authorize;
      if (authorize) q('authorize').textContent = tr('Autoriser {n}', { n: HR_SOURCE_NAME[authorize] });
    },
    busy(on) {
      sources.forEach((b) => (b.disabled = on));
    },
  };
  return view;
}
