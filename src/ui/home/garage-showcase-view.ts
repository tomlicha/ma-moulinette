import './garage-showcase.css';
import type { PlaceKey, ShowcaseState } from '../../app/garage-showcase';
import { showcasePanel } from './garage-showcase-model';

/** Un rectangle à l'écran, en pixels CSS depuis le coin de la scène. */
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ShowcaseSignals {
  select(index: number): void;
  step(key: PlaceKey): void;
}

const KEYS = new Set<string>(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);

const node = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

/**
 * Le panneau de la vitrine des défis (docs/superpowers/specs/2026-12-15-vestiaire-garage-design.md) : « Défis », le
 * compte, et la place choisie ; ‹ › passent à la voisine. Les places sont de vrais boutons posés sur la vitrine, qui
 * suivent la scène ; les flèches du clavier y passent d'une place à l'autre. Une Vue : elle affiche et signale.
 */
export class GarageShowcaseView {
  private readonly buttons: HTMLButtonElement[] = [];
  /** Le défi choisi, lu à voix haute quand il change. */
  private readonly cardHost = node('div', 'gs-card-host');
  /** ‹ › et « 3 / 22 » : faits une fois, pour que le focus reste sur la flèche qu'on vient de toucher. */
  private readonly prev: HTMLButtonElement;
  private readonly next: HTMLButtonElement;
  private readonly at = node('span', 'gs-at');

  constructor(
    body: HTMLElement,
    private readonly heading: { kicker: HTMLElement; title: HTMLElement },
    private readonly placesHost: HTMLElement,
    private readonly signals: ShowcaseSignals,
  ) {
    placesHost.addEventListener('keydown', (e) => {
      if (!KEYS.has(e.key)) return;
      e.preventDefault();
      signals.step(e.key as PlaceKey);
    });
    const arrow = (key: PlaceKey, label: string, text: string) => {
      const b = node('button', 'gs-step', text);
      b.type = 'button';
      b.setAttribute('aria-label', label);
      b.addEventListener('click', () => this.signals.step(key));
      return b;
    };
    this.prev = arrow('ArrowLeft', 'Défi précédent', '‹');
    this.next = arrow('ArrowRight', 'Défi suivant', '›');
    this.cardHost.setAttribute('aria-live', 'polite');
    const nav = node('div', 'gs-nav');
    nav.append(this.prev, this.at, this.next);
    body.replaceChildren(this.cardHost, nav);
  }

  render(s: ShowcaseState): void {
    const p = showcasePanel(s);
    this.heading.kicker.textContent = p.kicker;
    this.heading.title.textContent = p.title;
    const card = node('div', `gs-card gs-${p.card.kind}`);
    card.append(node('b', 'gs-name', p.card.title), node('p', 'gs-line', p.card.line));
    if (p.card.progress) {
      const bar = node('i', 'gs-bar');
      const fill = node('i', '');
      fill.style.width = `${Math.round(p.card.progress.share * 100)}%`;
      bar.append(fill);
      card.append(bar, node('strong', 'gs-count', p.card.progress.label));
    }
    for (const t of p.card.detail) card.append(node('span', 'gs-detail', t));
    this.cardHost.replaceChildren(card);
    // Une flèche au bout de la vitrine s'éteint ; si elle avait le focus, il passe à l'autre plutôt qu'à la page.
    const off = { prev: s.selected === 0, next: s.selected === s.states.length - 1 };
    const lost = (off.prev && document.activeElement === this.prev) || (off.next && document.activeElement === this.next);
    this.prev.disabled = off.prev;
    this.next.disabled = off.next;
    if (lost) (off.prev ? this.next : this.prev).focus({ preventScroll: true });
    this.at.textContent = `${s.selected + 1} / ${s.states.length}`;

    // Les places : un bouton chacune, refait seulement si le nombre change.
    const hadFocus = this.buttons.includes(document.activeElement as HTMLButtonElement);
    while (this.buttons.length > p.places.length) this.buttons.pop()!.remove();
    while (this.buttons.length < p.places.length) {
      const i = this.buttons.length;
      const b = node('button', 'gs-place');
      b.type = 'button';
      b.addEventListener('click', () => this.signals.select(i));
      this.placesHost.append(b);
      this.buttons.push(b);
    }
    p.places.forEach((place, i) => {
      const b = this.buttons[i]!;
      b.dataset.defi = place.id;
      b.dataset.kind = place.kind;
      b.setAttribute('aria-label', place.label);
      b.setAttribute('aria-pressed', String(place.pressed));
      b.tabIndex = place.pressed ? 0 : -1; // une seule place dans l'ordre du clavier ; les flèches font le reste
    });
    if (hadFocus) this.buttons[s.selected]?.focus({ preventScroll: true });
    this.placesHost.hidden = false;
  }

  /** Pose chaque bouton sur sa place à l'écran ; une place hors de l'écran est cachée. */
  place(rects: readonly (Rect | null)[]): void {
    this.buttons.forEach((b, i) => {
      const r = rects[i];
      b.hidden = !r;
      if (!r) return;
      b.style.transform = `translate(${Math.round(r.x)}px, ${Math.round(r.y)}px)`;
      b.style.width = `${Math.round(r.w)}px`;
      b.style.height = `${Math.round(r.h)}px`;
    });
  }

  hide(): void {
    this.placesHost.hidden = true;
  }
}
