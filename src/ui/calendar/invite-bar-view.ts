import { tr } from '../../shared/i18n/tr';
import type { FriendRow } from './plan-model';

/** La barre d'« Inviter » une sortie : tous mes amis, et où en est chacun. Elle affiche et signale. */

export interface InviteBarState {
  title: string;
  /** La sortie à laquelle on invite. */
  sub: string;
  rows: readonly FriendRow[];
  /** À la place des amis (on les cherche, aucun, serveur muet), ou un refus. */
  note?: string | undefined;
}

interface Actions {
  send(userId: string): void;
  back(): void;
}

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string) => {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
};

export class InviteBarView {
  private readonly title = make('b', 'wall-bar-title');
  private readonly sub = make('span', 'wall-bar-sub');
  private readonly note = make('span', 'wall-bar-note');
  private readonly back = make('button', 'wall-btn wall-back');
  private readonly list = make('ul', 'wall-mates');
  private readonly byId = new Map<string, HTMLButtonElement>();

  constructor(
    private readonly host: HTMLElement,
    private readonly actions: Actions,
  ) {
    host.classList.add('wall-bar', 'wall-inviting');
    host.hidden = true;
    this.back.type = 'button';
    this.back.dataset.act = 'back';
    this.back.textContent = '‹';
    this.back.setAttribute('aria-label', tr('Retour aux sorties'));
    this.back.addEventListener('click', () => actions.back());
    this.note.setAttribute('role', 'status');
    this.list.setAttribute('aria-label', tr('Mes amis'));
    // La molette d'une souris fait défiler la rangée, qui n'a pas d'autre prise sans doigt ni pavé.
    this.list.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) this.list.scrollLeft += e.deltaY;
    });
    const text = make('div', 'wall-bar-text');
    text.append(this.title, this.sub, this.note);
    host.replaceChildren(this.back, text, this.list);
  }

  /** `undefined` : on n'invite pas. */
  render(s: InviteBarState | undefined): void {
    this.host.hidden = !s;
    if (!s) return;
    for (const [el, text] of [
      [this.title, s.title],
      [this.sub, s.sub],
      [this.note, s.note ?? ''],
    ] as const)
      if (el.textContent !== text) el.textContent = text;
    this.sub.hidden = !!s.note;
    this.note.hidden = !s.note;
    this.list.hidden = !s.rows.length;
    s.rows.forEach((row, i) => {
      const item = this.button(row).parentElement!;
      if (this.list.children[i] !== item) this.list.insertBefore(item, this.list.children[i] ?? null);
    });
    while (this.list.children.length > s.rows.length) this.list.lastElementChild!.remove();
  }

  focus(): void {
    this.back.focus({ preventScroll: true });
  }

  /** Le bouton de cet ami, gardé d'un rendu à l'autre : le focus reste (d'où `aria-disabled`, pas `disabled`). */
  private button(row: FriendRow): HTMLButtonElement {
    let b = this.byId.get(row.id);
    if (!b) {
      b = make('button', 'wall-mate');
      b.type = 'button';
      b.dataset.uid = row.id;
      b.append(make('b', 'wall-mate-name'), make('span', 'wall-mate-state'));
      b.addEventListener('click', () => this.actions.send(row.id));
      make('li', 'wall-mate-item').append(b);
      this.byId.set(row.id, b);
    }
    const [name, state] = [b.children[0] as HTMLElement, b.children[1] as HTMLElement];
    if (name.textContent !== row.name) name.textContent = row.name;
    if (state.textContent !== row.label) state.textContent = row.label;
    b.setAttribute('aria-label', row.aria);
    b.setAttribute('aria-disabled', String(row.disabled));
    return b;
  }
}
