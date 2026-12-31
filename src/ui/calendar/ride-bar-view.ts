import type { BarAct, BarButton, BarContent } from './wall-model';

/** La barre du bas, au mur : la sortie choisie (ou l'ami), ses inscrits et ses gestes. Elle affiche et signale. */

const ICON_AGENDA =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4M12 13v4M10 15h4"/></svg>';

const ICON_POSTER =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 15V4M8 8l4-4 4 4M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"/></svg>';

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string) => {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
};

/** N'écrit que ce qui change : Safari perd le clic d'un bouton dont le texte est réécrit pendant l'appui. */
const write = (e: HTMLElement, text: string) => {
  if (e.textContent !== text) e.textContent = text;
};

export class RideBarView {
  private readonly title = make('b', 'wall-bar-title');
  private readonly sub = make('span', 'wall-bar-sub');
  private readonly note = make('span', 'wall-bar-note');
  private readonly riders = make('span', 'wall-bar-riders');
  private readonly buttons = make('div', 'wall-bar-actions');
  private readonly byAct = new Map<BarAct, HTMLButtonElement>();

  constructor(
    private readonly host: HTMLElement,
    private readonly onAct: (act: BarAct) => void,
  ) {
    host.classList.add('wall-bar');
    host.hidden = true;
    const text = make('div', 'wall-bar-text');
    text.append(this.title, this.sub, this.note);
    this.note.setAttribute('role', 'status');
    this.riders.setAttribute('aria-hidden', 'true');
    host.replaceChildren(text, this.riders, this.buttons);
  }

  /** `undefined` : le mur est quitté. */
  render(b: BarContent | undefined): void {
    this.host.hidden = !b;
    if (!b) return;
    write(this.title, b.title);
    write(this.sub, b.sub ?? '');
    write(this.note, b.note ?? '');
    this.sub.hidden = !b.sub || !!b.note; // sur téléphone, la note prend la place du détail
    this.note.hidden = !b.note;
    const riders = b.riders.join(' ');
    if (this.riders.dataset.riders !== riders) {
      this.riders.dataset.riders = riders;
      this.riders.replaceChildren(
        ...b.riders.map((r) => {
          const dot = make('span', 'wall-bar-rider');
          dot.textContent = r;
          return dot;
        }),
      );
    }
    const back = b.buttons.find((s) => s.act === 'back');
    const rest = b.buttons.filter((s) => s !== back);
    if (back) {
      const button = this.button(back);
      if (this.host.firstChild !== button) this.host.prepend(button);
    } else this.byAct.get('back')?.remove();
    rest.forEach((spec, i) => {
      const button = this.button(spec);
      if (this.buttons.children[i] !== button) this.buttons.insertBefore(button, this.buttons.children[i] ?? null);
    });
    while (this.buttons.children.length > rest.length) this.buttons.lastElementChild!.remove();
  }

  /** Le bouton de ce geste, gardé d'un rendu à l'autre : le focus reste. */
  private button(spec: BarButton): HTMLButtonElement {
    let b = this.byAct.get(spec.act);
    // Le même geste passe du mot au dessin : le bouton est alors refait.
    if (b && (b.dataset.icon !== undefined) !== !!spec.icon) {
      b.remove();
      b = undefined;
    }
    if (!b) {
      b = make('button', 'wall-btn');
      b.type = 'button';
      b.dataset.act = spec.act;
      if (spec.act === 'ics') b.innerHTML = ICON_AGENDA;
      else if (spec.icon) {
        b.dataset.icon = '';
        b.innerHTML = ICON_POSTER;
      } else if (spec.act === 'back') {
        b.classList.add('wall-back');
        b.textContent = '‹';
      } else b.append(make('span', 'wall-btn-label'), make('span', 'wall-btn-detail'));
      b.addEventListener('click', () => this.onAct(spec.act));
      this.byAct.set(spec.act, b);
    }
    b.classList.toggle('wall-btn-main', spec.main);
    // `aria-disabled` et non `disabled` : le focus reste, et l'action ignore le toucher.
    b.setAttribute('aria-disabled', String(!!spec.disabled));
    if (spec.act === 'ics' || spec.act === 'back' || spec.icon) b.setAttribute('aria-label', spec.label);
    else {
      const [label, detail] = [b.children[0] as HTMLElement, b.children[1] as HTMLElement];
      write(label, spec.label);
      write(detail, spec.detail ?? '');
      detail.hidden = spec.detail === undefined;
    }
    return b;
  }
}
