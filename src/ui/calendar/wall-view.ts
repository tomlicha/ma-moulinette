import { tr } from '../../shared/i18n/tr';
import './wall.css';
import { ICON_CLOSE } from '../whatsnew/whats-new-art';

/**
 * Le mur des sorties (docs/superpowers/specs/2026-12-30-sorties-au-mur-design.md), par-dessus la vue 3D : le titre, la
 * croix, un bouton sur chaque affiche (l'affiche choisie cerclée d'orange), les flèches des pages et le glissé. La scène
 * dessine les affiches ; ici on les touche.
 */

export interface WallViewState {
  subtitle: string;
  /** Les quatre emplacements, dans l'ordre : une sortie, « Proposer une sortie » (ou l'aperçu qui se dessine), ou rien. */
  posters: ({ id: string; label: string; selected: boolean } | { propose: true } | { preview: string } | undefined)[];
  hasPrev: boolean;
  hasNext: boolean;
}

interface Actions {
  close(): void;
  /** Le titre : tous les coureurs en ligne. */
  everyone(): void;
  pick(id: string): void;
  propose(): void;
  step(dir: -1 | 1): void;
}

type Rect = { x: number; y: number; w: number; h: number } | null;

const SLOTS = 4;
/** Au-delà, un glissé change de page ; en deçà de `TAP`, c'est un toucher. */
const SWIPE = 40;
const TAP = 10;

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string) => {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
};

export class WallView {
  private readonly title = make('button', 'wall-title');
  private readonly subtitle = make('span', 'wall-subtitle');
  private readonly closer = make('button', 'wall-close');
  private readonly posters = Array.from({ length: SLOTS }, () => make('button', 'wall-poster'));
  private readonly arrows = [make('button', 'wall-arrow'), make('button', 'wall-arrow')] as const;
  private state: WallViewState | undefined;
  private from: { x: number; y: number } | undefined;
  /** Le doigt a glissé : le clic qui suit ne vaut pas un toucher. */
  private dragged = false;

  constructor(
    private readonly host: HTMLElement,
    private readonly actions: Actions,
  ) {
    host.classList.add('wall-layer');
    host.hidden = true;
    for (const b of [this.title, this.closer, ...this.posters, ...this.arrows]) b.type = 'button';
    const word = make('b', 'wall-word');
    word.textContent = tr('Sorties');
    this.title.append(word, this.subtitle);
    this.title.setAttribute('aria-label', tr('Sorties : voir tous les coureurs en ligne'));
    this.title.addEventListener('click', () => actions.everyone());
    this.closer.innerHTML = ICON_CLOSE;
    this.closer.setAttribute('aria-label', tr('Fermer le mur des sorties'));
    this.closer.addEventListener('click', () => actions.close());
    this.posters.forEach((b, i) => b.addEventListener('click', () => this.touch(i)));
    this.arrows.forEach((b, i) => {
      b.dataset.dir = i ? '1' : '-1';
      b.textContent = i ? '›' : '‹';
      b.setAttribute('aria-label', i ? tr('Sorties suivantes') : tr('Sorties précédentes'));
      b.addEventListener('click', () => actions.step(i ? 1 : -1));
    });
    host.replaceChildren(this.title, this.closer, ...this.posters, ...this.arrows);
    host.addEventListener('pointerdown', (e) => {
      this.from = { x: e.clientX, y: e.clientY };
      this.dragged = false;
    });
    host.addEventListener('pointerup', (e) => this.release(e.clientX, e.clientY));
    host.addEventListener('pointercancel', () => (this.from = undefined));
  }

  /** `undefined` : le mur est quitté. */
  render(s: WallViewState | undefined): void {
    this.state = s;
    this.host.hidden = !s;
    if (!s) return;
    if (this.subtitle.textContent !== s.subtitle) this.subtitle.textContent = s.subtitle;
    const lost = document.activeElement;
    this.posters.forEach((b, i) => {
      const p = s.posters[i];
      b.hidden = !p;
      if (!p) return;
      const ride = 'id' in p;
      b.setAttribute('aria-label', ride ? p.label : 'preview' in p ? p.preview : tr('Proposer une sortie'));
      b.dataset.kind = ride ? 'ride' : 'preview' in p ? 'preview' : 'propose';
      // L'aperçu se regarde : il ne se touche pas.
      b.tabIndex = 'preview' in p ? -1 : 0;
      if ('preview' in p) b.setAttribute('aria-disabled', 'true');
      else b.removeAttribute('aria-disabled');
      if (ride) b.setAttribute('aria-pressed', String(p.selected));
      else b.removeAttribute('aria-pressed');
    });
    this.arrows[0].hidden = !s.hasPrev;
    this.arrows[1].hidden = !s.hasNext;
    // La page tournée, la flèche ou l'affiche touchée a pu disparaître : on reste sur la choisie.
    if (lost instanceof HTMLElement && this.host.contains(lost) && lost.hidden) this.focus();
  }

  /** Pose les boutons sur les affiches de la scène (pixels CSS), et les flèches sur leurs bords extérieurs. */
  place(rects: readonly Rect[]): void {
    this.posters.forEach((b, i) => {
      const r = rects[i];
      b.style.visibility = r ? '' : 'hidden';
      if (r) Object.assign(b.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    });
    const [first, last] = [rects[0], rects[2]];
    if (first) Object.assign(this.arrows[0].style, { left: `${first.x}px`, top: `${first.y + first.h / 2}px` });
    if (last) Object.assign(this.arrows[1].style, { left: `${last.x + last.w}px`, top: `${last.y + last.h / 2}px` });
  }

  /** L'affiche choisie, sinon la première montrée. */
  focus(): void {
    const chosen = this.posters.find((b) => !b.hidden && b.getAttribute('aria-pressed') === 'true') ?? this.posters.find((b) => !b.hidden) ?? this.closer;
    chosen.focus();
  }

  /** La part de la hauteur `sceneHeight` laissée aux affiches, entre le titre et la barre. */
  band(sceneHeight: number): { top: number; bottom: number } {
    const top = this.title.getBoundingClientRect().bottom - this.host.getBoundingClientRect().top;
    const reserve = parseFloat(getComputedStyle(this.host).getPropertyValue('--wall-reserve')) || 0;
    const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
    return { top: clamp((top + 16) / sceneHeight, 0.05, 0.3), bottom: clamp((sceneHeight - reserve - 10) / sceneHeight, 0.5, 0.92) };
  }

  private touch(i: number): void {
    if (this.dragged) return;
    const p = this.state?.posters[i];
    if (!p) return;
    // Safari ne donne pas le focus au bouton touché : sans cela, l'anneau resterait sur l'affiche quittée.
    this.posters[i]!.focus({ preventScroll: true });
    if ('id' in p) this.actions.pick(p.id);
    else if ('propose' in p) this.actions.propose();
  }

  private release(x: number, y: number): void {
    const from = this.from;
    this.from = undefined;
    if (!from || !this.state) return;
    const dx = x - from.x;
    this.dragged = Math.hypot(dx, y - from.y) >= TAP;
    if (Math.abs(dx) <= SWIPE || Math.abs(dx) < Math.abs(y - from.y)) return;
    if (dx < 0 && this.state.hasNext) this.actions.step(1);
    if (dx > 0 && this.state.hasPrev) this.actions.step(-1);
  }
}
