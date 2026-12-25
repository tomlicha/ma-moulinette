import './garage-door.css';
import type { DoorState } from '../../app/garage-door';
import type { DoorSign } from '../calendar/calendar-model';
import { ACTIVITY_LABEL } from '../../domain/progress/wardrobe/look';
import { placeNames, shortName, type Rect } from '../../domain/garage/name-places';
import type { SpotRect } from './garage-spots';

export interface VisitorsActions {
  /** Un nom touché : « Avec les amis ». */
  open(): void;
  /** L'enseigne touchée. */
  sign(s: DoorSign): void;
}

/** L'enseigne pend juste sous le haut de la porte ; au plus près des bords de l'écran. */
const SIGN_DROP_PX = 6;
const SIGN_MARGIN_PX = 8;

const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Par-dessus la porte (docs/design/accueil-garage.md) : l'enseigne du prochain rendez-vous, pendue au rideau, et le nom de
 * chaque ami au-dessus de lui. Une Vue.
 */
export class GarageVisitorsView {
  private readonly names = document.createElement('div');
  private readonly board = document.createElement('button');
  private readonly when = document.createElement('small');
  private readonly time = document.createElement('b');
  private readonly what = document.createElement('span');
  private readonly riders = document.createElement('span');
  private content: DoorSign | undefined;

  /** `header` : l'en-tête de l'accueil, au-dessus duquel aucun nom ne monte. */
  constructor(host: HTMLElement, private readonly header: HTMLElement, private readonly actions: VisitorsActions) {
    this.names.className = 'garage-visitors';
    this.board.type = 'button';
    this.board.className = 'garage-sign';
    // Le carton du jour à gauche (comme une feuille d'éphéméride), la séance et qui en est à droite.
    const date = document.createElement('span');
    date.className = 'garage-sign-date';
    date.append(this.when, this.time);
    const body = document.createElement('span');
    body.className = 'garage-sign-body';
    this.what.className = 'garage-sign-title';
    this.riders.className = 'garage-sign-riders';
    body.append(this.what, this.riders);
    this.board.append(date, body);
    this.board.addEventListener('click', () => this.content && this.actions.sign(this.content));
    host.append(this.board, this.names);
    this.setSign(undefined);
    this.render({ open: false, connected: false, friends: [], shown: [], more: 0 });
  }

  render(s: DoorState): void {
    this.names.replaceChildren(
      ...s.shown.map((v) => {
        // Le prénom seul, « ▸ » s’il roule et, dessous, ce qu’il fait : trois noms tiennent côte à côte sur un téléphone.
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'garage-visitor';
        b.addEventListener('click', () => this.actions.open());
        b.dataset.riding = String(v.riding);
        // La pastille est plus petite que la cible du doigt : elle cache moins l'ami qu'elle nomme.
        const pill = document.createElement('span');
        pill.className = 'garage-visitor-pill';
        const name = document.createElement('span');
        name.className = 'garage-visitor-name';
        name.textContent = shortName(v.name);
        pill.append(name);
        if (v.riding) {
          const join = document.createElement('small');
          join.textContent = '▸';
          pill.append(join);
        }
        b.append(pill);
        const doing = v.activity && ACTIVITY_LABEL[v.activity];
        if (doing) {
          const line = document.createElement('small');
          line.className = 'garage-visitor-doing';
          line.textContent = doing;
          pill.append(line);
        }
        b.setAttribute('aria-label', `${v.name}, ${doing?.toLowerCase() ?? (v.riding ? 'en sortie' : 'en ligne')}`);
        b.style.display = 'none';
        return b;
      }),
    );
  }

  /** Ce que l'enseigne annonce ; rien à annoncer : pas d'enseigne. */
  setSign(s: DoorSign | undefined): void {
    this.content = s;
    this.board.hidden = !s;
    if (!s) return;
    this.board.dataset.open = String(s.open);
    this.when.textContent = s.when;
    this.time.textContent = s.time;
    this.what.textContent = s.open ? 'Rejoindre ▸' : s.name;
    this.board.setAttribute('aria-label', s.open ? `Salle ouverte · Rejoindre : ${s.name}` : `${s.when} · ${s.time} ${s.name}`);
    this.riders.replaceChildren(
      ...s.riders.map((text) => Object.assign(document.createElement('span'), { textContent: text })),
    );
  }

  /**
   * Pose l'enseigne en haut de la porte (`door`), puis chaque nom au-dessus de la place de son ami, sans chevauchement
   * (domain/garage/name-places.ts). Rend vrai quand l'étiquette « Moi » (`me`) doit descendre pour leur laisser la place.
   */
  place(rects: readonly (SpotRect | null)[], door: SpotRect | null, me?: Rect): boolean {
    const origin = this.names.getBoundingClientRect();
    const width = this.names.clientWidth;
    const minTop = this.header.getBoundingClientRect().bottom - origin.top;
    const buttons = [...this.names.children] as HTMLElement[];
    const wishes = buttons.map((b, k) => {
      const r = rects[k];
      b.style.display = r ? '' : 'none';
      if (!r) return null;
      // En quinconce : la place du milieu, plus loin, garde son nom plus haut.
      return { cx: r.x + r.w / 2, bottom: r.y - (k % 2 ? 22 : 0), w: b.offsetWidth, h: b.offsetHeight };
    });
    const namesTop = Math.min(...wishes.flatMap((w) => (w ? [Math.max(minTop, w.bottom - w.h)] : [])));
    const sign = this.placeSign(door, width, namesTop);
    const underSign = !!(sign && me && overlaps(sign, me));
    const { places, meLow } = placeNames(wishes, { width, minTop, ...(sign ? { avoid: [sign] } : {}), ...(me && !underSign ? { me } : {}) });
    places.forEach((p, k) => {
      // La feuille de style pose le bouton par le milieu de son bas.
      if (p) Object.assign(buttons[k]!.style, { left: `${Math.round(p.x + p.w / 2)}px`, top: `${Math.round(p.y + p.h)}px` });
    });
    return meLow || underSign;
  }

  /**
   * L'enseigne au milieu du haut de la porte, remontée s'il le faut au-dessus des noms (`namesTop`), jusque dans l'en-tête
   * dont le milieu est libre ; gardée dans l'écran. Rend sa place, pour que les noms l'évitent.
   */
  private placeSign(door: SpotRect | null, width: number, namesTop: number): Rect | undefined {
    if (!this.content) return undefined;
    this.board.style.display = door ? '' : 'none';
    if (!door) return undefined;
    const w = this.board.offsetWidth;
    const h = this.board.offsetHeight;
    if (!w) return undefined; // cachée (chargement, panneau ouvert)
    const x = Math.max(SIGN_MARGIN_PX, Math.min(door.x + door.w / 2 - w / 2, width - w - SIGN_MARGIN_PX));
    const y = Math.max(SIGN_MARGIN_PX, Math.min(door.y + SIGN_DROP_PX, namesTop - h - 4));
    Object.assign(this.board.style, { left: `${Math.round(x)}px`, top: `${Math.round(y)}px` });
    return { x, y, w, h };
  }
}
