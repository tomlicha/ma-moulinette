import type { DressState, WardrobeSignals } from '../../app/dressing-state';
import { wardrobePanel } from './garage-wardrobe-model';

/**
 * Le panneau du vestiaire du garage (docs/superpowers/specs/2026-12-15-vestiaire-garage-design.md) : en tête Homme / Femme
 * et Vélo / Course, puis les emplacements, les pièces par pages et le bouton d'un niveau en attente ; en choix, les trois
 * pièces offertes, qu'on essaie avant de prendre. Une Vue : elle affiche l'état et signale les gestes, sans règle.
 */
export class GarageWardrobeView {
  constructor(
    private readonly host: HTMLElement,
    private readonly heading: { kicker: HTMLElement; title: HTMLElement },
    private readonly signals: WardrobeSignals,
  ) {}

  render(s: DressState): void {
    const p = wardrobePanel(s);
    this.heading.kicker.textContent = p.level;
    this.heading.title.textContent = p.title;
    const toggles = el('div', 'gw-toggles');
    toggles.append(
      this.switch('Personnage', p.figures.map((f) => ({ label: f.label, pressed: f.pressed, key: f.figure, act: () => this.signals.figure(f.figure) }))),
      this.switch('Sport', p.sports.map((x) => ({ label: x.label, pressed: x.pressed, key: x.sport, act: () => this.signals.sport(x.sport) }))),
    );
    if (s.mode === 'choice' && p.offers) {
      const offers = el('div', 'gw-offers');
      for (const o of p.offers) {
        const card = button(`gw-offer${o.trying ? ' gw-trying' : ''}`, () => this.signals.tryOn(o.id));
        card.dataset.piece = o.id;
        card.setAttribute('aria-pressed', String(o.trying));
        card.append(dot(o.swatch), el('b', '', o.name), el('span', '', o.slotLabel));
        offers.append(card);
      }
      const tried = p.offers.find((o) => o.trying);
      const take = button('gw-shine', () => tried && this.signals.take(tried.id));
      take.textContent = tried ? 'Je la prends' : 'Touche une pièce pour l’essayer';
      take.disabled = !tried;
      take.dataset.c = 'take';
      const later = button('gw-pill', () => this.signals.later());
      later.textContent = '‹ Plus tard';
      later.dataset.c = 'later';
      const foot = el('div', 'gw-foot');
      foot.append(later, take);
      this.host.replaceChildren(toggles, el('p', 'gw-note', 'Une pièce au choix. Les deux autres reviendront.'), offers, foot, el('p', 'gw-note', p.after ?? ''));
      this.host.dataset.mode = 'choice';
      return;
    }
    const slots = el('nav', 'gw-slots');
    slots.setAttribute('aria-label', 'Emplacements');
    for (const x of p.slots) {
      const b = button('gw-slot', () => this.signals.slot(x.slot));
      b.dataset.slot = x.slot;
      b.setAttribute('aria-pressed', String(x.pressed));
      b.append(el('span', '', x.label), el('small', '', String(x.count)));
      slots.append(b);
    }
    const grid = el('div', 'gw-grid');
    grid.setAttribute('aria-label', p.slotTitle);
    const slot = p.slots.find((x) => x.pressed)!.slot;
    for (const piece of p.pieces) {
      const b = button('gw-piece', () => this.signals.wear(slot, piece.id));
      b.dataset.piece = piece.id ?? 'origine';
      b.setAttribute('aria-pressed', String(piece.worn));
      b.append(dot(piece.swatch), el('span', '', piece.name));
      if (piece.badge) b.append(el('small', '', piece.badge));
      grid.append(b);
    }
    const foot = el('div', 'gw-foot');
    if (p.pager.pages > 1) {
      const prev = button('gw-round', () => this.signals.page(-1));
      prev.textContent = '‹';
      prev.setAttribute('aria-label', 'Pièces précédentes');
      prev.disabled = p.pager.page === 0;
      const next = button('gw-round', () => this.signals.page(1));
      next.textContent = '›';
      next.setAttribute('aria-label', 'Pièces suivantes');
      next.disabled = p.pager.page >= p.pager.pages - 1;
      foot.append(prev, el('span', 'gw-page', `${p.pager.page + 1} / ${p.pager.pages}`), next);
    }
    if (p.choose) {
      const choose = button('gw-shine', () => this.signals.choice());
      choose.textContent = p.choose;
      choose.dataset.c = 'choose';
      foot.append(choose);
    }
    this.host.replaceChildren(toggles, slots, grid, foot);
    this.host.dataset.mode = 'outfit';
  }

  private switch(label: string, options: { label: string; pressed: boolean; key: string; act: () => void }[]): HTMLElement {
    const g = el('div', 'gw-switch');
    g.setAttribute('role', 'group');
    g.setAttribute('aria-label', label);
    g.dataset.on = String(options.findIndex((o) => o.pressed));
    for (const o of options) {
      const b = button('', () => !o.pressed && o.act());
      b.textContent = o.label;
      b.dataset.key = o.key;
      b.setAttribute('aria-pressed', String(o.pressed));
      g.append(b);
    }
    return g;
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
}

function button(cls: string, act: () => void): HTMLButtonElement {
  const b = el('button', cls);
  b.type = 'button';
  b.addEventListener('click', act);
  return b;
}

function dot(swatch: string): HTMLElement {
  const d = el('i', 'gw-dot');
  d.style.background = swatch;
  return d;
}
