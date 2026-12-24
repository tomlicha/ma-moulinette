import type { DoorState } from '../../app/garage-door';
import { ACTIVITY_LABEL } from '../../domain/progress/wardrobe/look';
import { placeNames, shortName, type Rect } from '../../domain/garage/name-places';
import type { SpotRect } from './garage-spots';

export interface VisitorsActions {
  /** Un nom touché : « Avec les amis ». */
  open(): void;
}

/**
 * Par-dessus la porte (docs/design/accueil-garage.md) : le nom de chaque ami au-dessus de lui. Une Vue.
 */
export class GarageVisitorsView {
  private readonly names = document.createElement('div');
  private state: DoorState | undefined;

  /** `header` : l'en-tête de l'accueil, au-dessus duquel aucun nom ne monte. */
  constructor(host: HTMLElement, private readonly header: HTMLElement, private readonly actions: VisitorsActions) {
    this.names.className = 'garage-visitors';
    host.append(this.names);
    this.render({ open: false, connected: false, friends: [], shown: [], more: 0 });
  }

  render(s: DoorState): void {
    this.state = s;
    this.names.hidden = !s.open;
    this.names.replaceChildren(
      ...s.shown.map((v) => {
        // Le prénom seul, et « ▸ » s'il roule : trois noms tiennent côte à côte sur un téléphone.
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'garage-visitor';
        b.addEventListener('click', () => this.actions.open());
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
        b.setAttribute('aria-label', `${v.name}, ${doing?.toLowerCase() ?? (v.riding ? 'en sortie' : 'en ligne')}`);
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
      return { cx: r.x + r.w / 2, bottom: r.y - (k % 2 ? 22 : 0), w: b.offsetWidth, h: b.offsetHeight };
    });
    const minTop = this.header.getBoundingClientRect().bottom - this.names.getBoundingClientRect().top;
    const { places, meLow } = placeNames(wishes, { width: this.names.clientWidth, minTop, ...(me ? { me } : {}) });
    places.forEach((p, k) => {
      // La feuille de style pose le bouton par le milieu de son bas.
      if (p) Object.assign(buttons[k]!.style, { left: `${Math.round(p.x + p.w / 2)}px`, top: `${Math.round(p.y + p.h)}px` });
    });
    return meLow;
  }
}
