import type { DoorState } from '../../app/garage-door';
import { ACTIVITY_LABEL } from '../../domain/progress/wardrobe/look';
import { placeNames, shortName, type Rect } from '../../domain/garage/name-places';
import type { SpotRect } from './garage-spots';

export interface VisitorsActions {
  pick(slot: number): void;
  list(): void;
  /** « Rendez-vous » : le calendrier « À venir ». */
  events(): void;
  close(): void;
}

/** Où un nom veut poser son bas, au plus haut : sa pastille tient sous le bandeau. */
const NAME_MIN_PX = 112;

function button(cls: string, text: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.textContent = text;
  b.addEventListener('click', onClick);
  return b;
}

/**
 * Par-dessus la porte, quand on l'a touchée (docs/design/accueil-garage.md) : un bandeau qui dit qui est là, avec la liste
 * « Rouler avec d'autres » et la fermeture, et le nom de chaque ami au-dessus de lui. Une Vue.
 */
export class GarageVisitorsView {
  private readonly bar = document.createElement('div');
  private readonly title = document.createElement('p');
  private readonly list: HTMLButtonElement;
  private readonly names = document.createElement('div');
  private state: DoorState | undefined;

  constructor(host: HTMLElement, private readonly actions: VisitorsActions) {
    this.bar.className = 'garage-door-bar';
    this.title.setAttribute('role', 'status');
    const events = button('garage-door-events', 'Rendez-vous', () => actions.events());
    this.list = button('garage-door-list', 'Tout le monde', () => actions.list());
    const close = button('garage-door-close', '✕', () => actions.close());
    close.setAttribute('aria-label', 'Fermer');
    this.bar.append(this.title, events, this.list, close);
    this.names.className = 'garage-visitors';
    host.append(this.names, this.bar);
    this.render({ open: false, connected: false, shown: [], more: 0 });
  }

  render(s: DoorState): void {
    this.state = s;
    this.bar.hidden = this.names.hidden = !s.open;
    const n = s.shown.length + s.more;
    this.title.textContent = s.notice ?? (!s.connected ? 'Relie ton compte à l’ordinateur pour voir tes amis' : n === 0 ? 'Aucun ami en ligne' : n === 1 ? '1 ami en ligne' : `${n} amis en ligne`);
    this.list.hidden = !s.connected;
    this.list.textContent = s.more ? `Tout le monde (+${s.more})` : 'Tout le monde';
    this.names.replaceChildren(
      ...s.shown.map((v) => {
        // Le prénom seul, « ▸ » s'il roule et, dessous, ce qu'il fait : trois noms tiennent côte à côte sur un téléphone.
        const b = button('garage-visitor', '', () => this.actions.pick(v.slot));
        b.dataset.riding = String(v.riding);
        const name = document.createElement('span');
        name.className = 'garage-visitor-name';
        name.textContent = shortName(v.name);
        b.append(name);
        if (v.riding) {
          const join = document.createElement('small');
          join.textContent = '▸';
          b.append(join);
        }
        const doing = v.activity && ACTIVITY_LABEL[v.activity];
        if (doing) {
          const line = document.createElement('small');
          line.className = 'garage-visitor-doing';
          line.textContent = doing;
          b.append(line);
        }
        b.setAttribute('aria-label', v.riding ? `${v.name}, ${doing?.toLowerCase() ?? 'en sortie'} : rejoindre` : `${v.name}, ${doing?.toLowerCase() ?? 'en ligne'}`);
        b.style.display = 'none';
        return b;
      }),
    );
  }

  /**
   * Pose chaque nom au-dessus de la place de son ami, sans chevauchement (domain/garage/name-places.ts). Rend vrai quand
   * l'étiquette « Moi » (`me`) doit descendre pour leur laisser la place.
   */
  place(rects: readonly (SpotRect | null)[], me?: Rect): boolean {
    if (!this.state?.open) return false;
    const buttons = [...this.names.children] as HTMLElement[];
    const wishes = buttons.map((b, k) => {
      const r = rects[k];
      b.style.display = r ? '' : 'none';
      if (!r) return null;
      // En quinconce : la place du milieu, plus loin, garde son nom plus haut.
      return { cx: r.x + r.w / 2, bottom: Math.max(NAME_MIN_PX, r.y - (k % 2 ? 22 : 0)), w: b.offsetWidth, h: b.offsetHeight };
    });
    const { places, meLow } = placeNames(wishes, { width: this.names.clientWidth, minTop: this.bar.offsetTop + this.bar.offsetHeight + 2, ...(me ? { me } : {}) });
    places.forEach((p, k) => {
      // La feuille de style pose le bouton par le milieu de son bas.
      if (p) Object.assign(buttons[k]!.style, { left: `${Math.round(p.x + p.w / 2)}px`, top: `${Math.round(p.y + p.h)}px` });
    });
    return meLow;
  }
}
