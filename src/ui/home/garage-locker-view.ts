import type { GarageItem } from '../../domain/garage/layout';

/** Une ligne du placard : un appareil, son état, celui qu'on connaît déjà. */
export interface LockerRow {
  item: GarageItem;
  state: 'disconnected' | 'connecting' | 'connected' | 'error';
  /** Nom de l'appareil branché, ou de celui qu'on connaît. */
  name?: string;
}

const LABEL: Record<GarageItem, { name: string; what: string }> = {
  trainer: { name: 'Home trainer', what: 'Le vélo sur son trainer' },
  hr: { name: 'Ceinture cardio', what: 'Sur toi, à vélo comme en courant' },
  treadmill: { name: 'Tapis de course', what: 'Pour courir dans le garage' },
  footpod: { name: 'Capteur de foulée', what: 'À ta chaussure' },
};

const ORDER: readonly GarageItem[] = ['trainer', 'hr', 'treadmill', 'footpod'];

/**
 * Le placard du garage (docs/design/accueil-garage.md) : une ligne par appareil, « Ajouter » ou « Installé ». Une Vue :
 * le geste « Ajouter » est signalé tout de suite (la recherche Bluetooth doit s'ouvrir dans le geste).
 */
export class GarageLockerView {
  private readonly rows = new Map<GarageItem, { row: HTMLElement; sub: HTMLElement; button: HTMLButtonElement }>();

  constructor(host: HTMLElement, onAdd: (item: GarageItem) => void) {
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

  render(rows: readonly LockerRow[]): void {
    for (const r of rows) {
      const el = this.rows.get(r.item)!;
      el.row.dataset.state = r.state;
      el.sub.textContent = r.name ?? LABEL[r.item].what;
      const text = r.state === 'connected' ? 'Installé' : r.state === 'connecting' ? 'Recherche…' : 'Ajouter';
      el.button.textContent = text;
      el.button.setAttribute('aria-label', `${text} : ${LABEL[r.item].name}`);
      el.button.setAttribute('aria-disabled', String(r.state === 'connected' || r.state === 'connecting'));
    }
  }
}
