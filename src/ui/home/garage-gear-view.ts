import { tr } from '../../shared/i18n/tr';
import { gearOf } from '../../domain/garage/devices';
import type { GarageItem } from '../../domain/garage/layout';

/** Une ligne du matériel : un appareil, son état, celui qu'on connaît déjà. */
export interface LockerRow {
  item: GarageItem;
  state: 'disconnected' | 'connecting' | 'connected' | 'error';
  /** Nom de l'appareil branché, ou de celui qu'on connaît. */
  name?: string;
}

const LABEL: Record<GarageItem, { name: string; what: string }> = {
  trainer: { name: tr('Home trainer'), what: tr('Le vélo sur son trainer') },
  hr: { name: tr('Ceinture cardio'), what: tr('Sur toi, à vélo comme en courant') },
  treadmill: { name: tr('Tapis de course'), what: tr('Pour courir dans le garage') },
  footpod: { name: tr('Capteur de foulée'), what: tr('À ta chaussure') },
};

const ORDER: readonly GarageItem[] = ['trainer', 'hr', 'treadmill', 'footpod'];

/** Le panneau du matériel ouvert depuis le vélo ou les chaussures : son surtitre, son titre, ses appareils. */
export function gearPanel(sport: 'bike' | 'run'): { kicker: string; title: string; items: GarageItem[] } {
  return sport === 'bike' ? { kicker: tr('À vélo'), title: tr('Ton home trainer'), items: gearOf('bike') } : { kicker: tr('En course'), title: tr('Ton tapis'), items: gearOf('run') };
}

/**
 * Le matériel du garage (docs/design/accueil-garage.md), ouvert en touchant le vélo ou les chaussures : une ligne par
 * appareil du sport, « Ajouter » ou « Connecté ». Une Vue : le geste « Ajouter » est signalé tout de suite (la recherche
 * Bluetooth doit s'ouvrir dans le geste).
 */
export class GarageGearView {
  private sport: 'bike' | 'run' = 'bike';

  private readonly rows = new Map<GarageItem, { row: HTMLElement; sub: HTMLElement; button: HTMLButtonElement }>();

  constructor(
    host: HTMLElement,
    private readonly heading: { kicker: HTMLElement; title: HTMLElement },
    onAdd: (item: GarageItem) => void,
  ) {
    for (const item of ORDER) {
      const row = document.createElement('div');
      row.className = 'locker-row';
      row.dataset.item = item;
      const txt = document.createElement('span');
      txt.className = 'locker-row-txt';
      const name = document.createElement('b');
      name.textContent = LABEL[item].name;
      const sub = document.createElement('span');
      txt.append(name, sub);
      const button = document.createElement('button');
      button.type = 'button';
      button.addEventListener('click', () => {
        if (row.dataset.state === 'connected' || row.dataset.state === 'connecting') return;
        onAdd(item);
      });
      row.append(txt, button);
      host.append(row);
      this.rows.set(item, { row, sub, button });
    }
    this.render(ORDER.map((item) => ({ item, state: 'disconnected' })));
  }

  /** Les appareils du sport `sport` (celui de l'objet touché ; sans lui, le dernier montré). */
  render(rows: readonly LockerRow[], sport: 'bike' | 'run' = this.sport): void {
    this.sport = sport;
    const panel = gearPanel(sport);
    this.heading.kicker.textContent = panel.kicker;
    this.heading.title.textContent = panel.title;
    for (const [item, el] of this.rows) {
      el.row.hidden = !panel.items.includes(item);
      el.row.style.order = String(panel.items.indexOf(item));
    }
    for (const r of rows) {
      const el = this.rows.get(r.item)!;
      el.row.dataset.state = r.state;
      el.sub.textContent = r.name ?? LABEL[r.item].what;
      const text = r.state === 'connected' ? tr('Connecté') : r.state === 'connecting' ? tr('Connexion…') : tr('Ajouter');
      el.button.textContent = text;
      el.button.setAttribute('aria-label', tr('{label} : {value}', { label: text, value: LABEL[r.item].name }));
      el.button.setAttribute('aria-disabled', String(r.state === 'connected' || r.state === 'connecting'));
    }
  }
}
