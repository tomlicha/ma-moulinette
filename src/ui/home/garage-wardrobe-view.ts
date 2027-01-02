import { tr, trn } from '../../shared/i18n/tr';
import type { DressState, WardrobeSignals } from '../../app/dressing-state';
import type { Paints, Slot, WardrobeSport } from '../../domain/progress/wardrobe/pieces';
import type { Figure } from '../../shared/figure';
import { paintDropsBalance } from '../progress/drops-balance';
import { wardrobePanel } from './garage-wardrobe-model';

/**
 * Le panneau du vestiaire du garage (docs/superpowers/specs/2026-12-15-vestiaire-garage-design.md) : en tête Homme / Femme
 * et Vélo / Course, puis les emplacements, les pièces par pages et le bouton d'un niveau en attente ; en choix, les trois
 * pièces offertes, qu'on essaie avant de prendre. Une Vue : elle affiche l'état et signale les gestes, sans règle.
 */
export class GarageWardrobeView {
  constructor(
    private readonly host: HTMLElement,
    private readonly heading: { kicker: HTMLElement; title: HTMLElement; balance: HTMLElement },
    private readonly signals: WardrobeSignals,
    /**
     * La photo d'une pièce seule (render/riders/piece-shots.ts) : son adresse si elle est prête, sinon une promesse. Sans
     * photo (pas de moteur de rendu, un échec, ou la chaussette), la case garde le dessin de la pièce.
     */
    private readonly photo?: (slot: Exclude<Slot, 'sock'>, paints: Paints, sport: WardrobeSport, figure: Figure) => string | Promise<string>,
  ) {}

  render(s: DressState): void {
    const p = wardrobePanel(s);
    const choosing = s.mode === 'choice' && !!p.offers;
    this.heading.kicker.textContent = choosing ? tr('Ta tenue') : p.level;
    this.heading.balance.hidden = choosing;
    paintDropsBalance(this.heading.balance, p.balance);
    this.heading.title.textContent = p.title;
    const toggles = el('div', 'gw-toggles');
    toggles.append(
      this.switch(tr('Personnage'), p.figures.map((f) => ({ label: f.label, pressed: f.pressed, key: f.figure, act: () => this.signals.figure(f.figure) }))),
      this.switch(tr('Sport'), p.sports.map((x) => ({ label: x.label, pressed: x.pressed, key: x.sport, act: () => this.signals.sport(x.sport) }))),
    );
    if (s.mode === 'choice' && p.offers) {
      const offers = el('div', 'gw-offers');
      for (const o of p.offers) {
        const card = button(`gw-tile gw-offer${o.trying ? ' gw-trying' : ''}`, () => this.signals.tryOn(o.id));
        card.dataset.piece = o.id;
        card.setAttribute('aria-pressed', String(o.trying));
        card.append(this.art(o.art, o.slot, o.paints, s), el('b', 'gw-name', o.name), el('span', 'gw-sub', o.slotLabel));
        offers.append(card);
      }
      const tried = p.offers.find((o) => o.trying);
      const take = button('gw-shine', () => tried && this.signals.take(tried.id));
      take.textContent = tried ? tr('Je la prends') : tr('Touche une pièce pour l’essayer');
      take.disabled = !tried;
      take.dataset.c = 'take';
      const later = button('gw-pill', () => this.signals.later());
      later.textContent = tr('‹ Plus tard');
      later.dataset.c = 'later';
      const foot = el('div', 'gw-foot');
      foot.append(later, take);
      this.host.replaceChildren(toggles, el('p', 'gw-note', tr('Une pièce au choix. Les autres reviendront.') + (p.after ? ` ${p.after}` : '')), offers, foot);
      this.host.dataset.mode = 'choice';
      return;
    }
    const groups = p.groups
      ? this.switch(tr('Partie'), p.groups.map((g) => ({ label: g.label, pressed: g.pressed, key: g.group, act: () => this.signals.slot(g.first) })))
      : undefined;
    const slots = el('nav', 'gw-slots');
    slots.setAttribute('aria-label', tr('Emplacements'));
    for (const x of p.slots) {
      const b = button('gw-slot', () => this.signals.slot(x.slot));
      b.dataset.slot = x.slot;
      b.title = x.label;
      b.setAttribute('aria-label', `${x.label}, ${trn(x.count, '{n} pièce', '{n} pièces')}`);
      b.setAttribute('aria-pressed', String(x.pressed));
      b.append(this.art(x.art, x.slot, x.paints, s));
      slots.append(b);
    }
    const head = el('div', 'gw-slot-head');
    head.append(el('b', '', p.slotTitle), el('span', '', trn(p.count + 1, '{n} modèle', '{n} modèles')));
    if (p.parts) head.append(this.switch(p.slotTitle, p.parts.map((x) => ({ label: x.label, pressed: x.pressed, key: x.slot, act: () => this.signals.slot(x.slot) }))));
    const grid = el('div', 'gw-grid');
    grid.setAttribute('aria-label', p.slotTitle);
    for (const piece of p.pieces) {
      if (piece.group === 'back') {
        const back = button('gw-tile gw-piece gw-back', () => this.signals.group(false));
        back.dataset.piece = 'groupe-retour';
        back.append(el('span', 'gw-name', piece.name));
        grid.append(back);
        continue;
      }
      const b = button(`gw-tile gw-piece${piece.price ? ' gw-sale' : ''}${piece.trying ? ' gw-trying' : ''}`, () => {
        if (piece.group) this.signals.group(true);
        else if (piece.price) this.signals.shop(piece.id!);
        else this.signals.wear(p.slot, piece.id);
      });
      b.dataset.piece = piece.group ? 'groupe-chrono' : (piece.id ?? 'origine');
      b.setAttribute('aria-pressed', String(piece.worn));
      b.append(this.art(piece.art, p.slot, piece.paints, s), el('span', 'gw-name', piece.name));
      if (piece.badge === tr('Défi')) b.append(el('small', 'gw-defi', tr('Défi')));
      if (piece.price) b.append(el('small', 'gw-price', piece.price));
      if (piece.worn) b.append(el('i', 'gw-check'));
      grid.append(b);
    }
    const foot = el('div', 'gw-foot');
    if (p.pager.pages > 1) {
      const prev = button('gw-round', () => this.signals.page(-1));
      prev.textContent = '‹';
      prev.setAttribute('aria-label', tr('Pièces précédentes'));
      prev.disabled = p.pager.page === 0;
      const next = button('gw-round', () => this.signals.page(1));
      next.textContent = '›';
      next.setAttribute('aria-label', tr('Pièces suivantes'));
      next.disabled = p.pager.page >= p.pager.pages - 1;
      foot.append(prev, el('span', 'gw-page', `${p.pager.page + 1} / ${p.pager.pages}`), next);
    }
    if (p.buy) {
      const { id, label, enabled } = p.buy;
      const buy = button('gw-shine', () => this.signals.buy(id));
      buy.textContent = label;
      buy.disabled = !enabled;
      buy.dataset.c = 'buy';
      foot.append(buy);
    } else if (p.choose) {
      const choose = button('gw-shine', () => this.signals.choice());
      choose.textContent = p.choose;
      choose.dataset.c = 'choose';
      foot.append(choose);
    }
    // Le sous-menu et ses emplacements : un seul bloc, les lignes du panneau ne changent pas.
    const part = el('div', 'gw-part');
    part.append(...(groups ? [groups, slots] : [slots]));
    this.host.replaceChildren(toggles, part, head, grid, foot);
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

  /**
   * La case d'une pièce : sa photo, d'après le vrai modèle ; en attendant, une case vide qui luit ; le dessin `svg` si la
   * photo ne vient pas.
   */
  private art(svg: string, slot: Slot, paints: Paints, s: DressState): HTMLElement {
    const box = el('span', 'gw-art');
    const drawing = () => {
      box.classList.remove('gw-wait');
      box.innerHTML = svg;
    };
    const shown = (url: string) => {
      box.classList.remove('gw-wait');
      const img = document.createElement('img');
      img.alt = '';
      img.decoding = 'async';
      img.src = url;
      box.replaceChildren(img);
    };
    let shot: string | Promise<string> | undefined;
    try {
      // La chaussette n'a pas de photo : son dessin est sa présentation en boutique (piece-art-sock.ts).
      shot = slot === 'sock' ? undefined : this.photo?.(slot, paints, s.content.sport, s.content.figure);
    } catch {
      shot = undefined;
    }
    if (typeof shot === 'string') shown(shot);
    else if (!shot) drawing();
    else {
      box.classList.add('gw-wait');
      shot.then(shown, drawing);
    }
    return box;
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

