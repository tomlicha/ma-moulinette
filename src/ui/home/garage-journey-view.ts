import { tr } from '../../shared/i18n/tr';
import './garage-journey.css';
import { caption, cardLabel, CARDS, linkPath, type Journey, type JourneyCard, type Rect, type ServiceId, type Side } from './garage-journey-model';

/** Les logos, avec les classes et les fichiers du menu du compte (ui/account/account.css). */
const LOGOS: Record<ServiceId, string> = {
  strava: '<img class="journey-wordmark" src="/strava/strava-logo-orange.svg" alt="">',
  intervals: '<span class="icu-logo"></span>',
  trainingpeaks: '<span class="tp-logo"></span>',
  'final-surge': '<img class="journey-wordmark" src="https://finalsurgelivestore.blob.core.windows.net/branding/fs.large.svg" alt="">',
  nolio: '<span class="nolio-logo"></span>',
  garmin: '<img class="journey-square" src="/garmin/garmin-connect-tile.png" alt="">',
};

/** La roue de la Moulinette, au centre du trajet. */
const WHEEL =
  '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="11" stroke="#c2410c" stroke-width="1.6" stroke-dasharray="1.6 1.28"/><circle cx="12" cy="12" r="8" stroke="#c2410c" stroke-width="1.8"/><path d="M12 12V5.4M12 12l6.3-2M12 12l3.9 5.3M12 12l-3.9 5.3M12 12l-6.3-2" stroke="#14171a" stroke-width="1.3"/><circle cx="12" cy="12" r="2.1" fill="#14171a"/></svg>';

const HEADS: Record<Side, string> = { from: tr('Tes séances arrivent de'), to: tr('…et ça repart vers') };

/**
 * Le trajet à l'écran de l'ordinateur (docs/design/ordinateur.md) : d'où viennent les séances à gauche, où elles repartent
 * à droite, des traits verts pour ce qui est relié. Les cartes sont créées une fois, puis mises à jour : le focus y reste.
 * Cette Vue affiche et signale des intentions ; l'état vient de garage-journey-model.ts.
 */
export class GarageJourneyView {
  private readonly panel: HTMLElement;
  private readonly body: HTMLElement;
  private readonly cards = new Map<string, HTMLButtonElement>();
  private readonly heads: HTMLElement[] = [];
  private readonly links: SVGSVGElement;
  private readonly hub: HTMLElement;
  private readonly caption: HTMLElement;
  private readonly start: HTMLElement;
  private readonly unavailable: HTMLElement;
  private readonly foot: HTMLElement;
  private readonly mention: HTMLElement;

  constructor(
    root: HTMLElement,
    private readonly rider: HTMLElement,
    on: { open(id: ServiceId): void; rename(): void; data(): void },
  ) {
    this.panel = root.closest<HTMLElement>('#garage-computer')!;
    this.body = root.parentElement!;
    const add = (parent: Element, tag: string, className: string, html = '') => {
      const el = document.createElement(tag);
      el.className = className;
      el.innerHTML = html;
      parent.append(el);
      return el;
    };

    this.links = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.links.setAttribute('class', 'journey-links');
    this.links.setAttribute('aria-hidden', 'true');
    root.append(this.links);

    for (const side of ['from', 'to'] as const) {
      const column = add(root, 'section', 'journey-col');
      column.dataset.side = side;
      this.heads.push(add(column, 'h3', 'journey-head', HEADS[side]));
      for (const c of CARDS.filter((c) => c.side === side)) {
        const card = add(
          column,
          'button',
          'journey-card',
          `<span class="journey-tile" aria-hidden="true">${LOGOS[c.id]}</span><span class="journey-text"><b>${c.name}</b><small>${c.note}</small></span><span class="journey-mark" aria-hidden="true"></span>`,
        ) as HTMLButtonElement;
        card.type = 'button';
        card.hidden = true;
        card.dataset.service = c.id;
        card.dataset.side = side;
        card.addEventListener('click', () => {
          card.focus({ preventScroll: true }); // la fenêtre fermée, le focus revient à la carte (Safari ne le donne pas au toucher)
          on.open(c.id);
        });
        this.cards.set(`${side}:${c.id}`, card);
      }
    }

    this.hub = add(root, 'div', 'journey-hub', WHEEL);
    this.caption = add(root, 'p', 'journey-caption', '<b>Ma Moulinette</b><small></small>');
    this.start = add(root, 'div', 'journey-start', `${WHEEL}<b>${tr('Commence par Strava')}</b>`);
    this.unavailable = add(root, 'p', 'journey-note journey-unavailable', tr('Comptes indisponibles pour l’instant'));
    this.foot = add(
      root,
      'footer',
      'journey-foot',
      `<button type="button" data-journey="name">${tr('Changer de nom')}</button><button type="button" data-journey="data">${tr('Mes données')}</button><span>Compatible with Strava</span>`,
    );
    this.mention = this.foot.querySelector('span')!;
    // La dernière sortie, écrite dans la page : ui/home/last-ride-view.ts la montre et l'écoute.
    const ride = this.body.querySelector('[data-journey="ride"]');
    if (ride) this.mention.before(ride);
    this.foot.querySelector('[data-journey="name"]')!.addEventListener('click', () => on.rename());
    this.foot.querySelector('[data-journey="data"]')!.addEventListener('click', () => on.data());

    // Les traits suivent la mise en page (fenêtre redimensionnée, écran passé en plein).
    new ResizeObserver(() => this.layoutLinks()).observe(this.body);
  }

  render(journey: Journey): void {
    const { account } = journey;
    this.panel.dataset.account = account;

    for (const [key, el] of this.cards) {
      const card = journey.cards.find((c) => `${c.side}:${c.id}` === key);
      el.hidden = !card;
      if (card) this.showCard(el, card);
    }
    for (const head of this.heads) head.hidden = account === 'unavailable';
    this.hub.hidden = this.caption.hidden = account !== 'in';
    this.start.hidden = account !== 'out';
    this.unavailable.hidden = account !== 'unavailable';
    // Le pied reste sans les comptes : la dernière sortie, gardée sur l'appareil, doit rester à portée.
    this.mention.hidden = account === 'unavailable';
    for (const b of this.foot.querySelectorAll<HTMLButtonElement>('[data-journey="name"], [data-journey="data"]')) b.hidden = account !== 'in';
    this.caption.querySelector('small')!.textContent = caption(journey);
    this.showRider(journey);
    this.layoutLinks();
  }

  /** Trace les traits des cartes reliées, d'après la mise en page (pas l'écran : insensible à la mise à l'échelle). */
  layoutLinks(): void {
    const cards = [...this.cards.values()].filter((c) => !c.hidden);
    const rect = (el: HTMLElement): Rect => {
      let x = 0;
      let y = 0;
      for (let e: HTMLElement | null = el; e && e !== this.body; e = e.offsetParent as HTMLElement | null) {
        x += e.offsetLeft;
        y += e.offsetTop;
      }
      return { x, y, w: el.offsetWidth, h: el.offsetHeight };
    };
    // Le milieu des deux colonnes : la roue s'y pose, « Commence par Strava » au-dessus, le bouton au-dessous.
    const boxes = cards.map(rect);
    if (boxes.length) {
      const middle = (Math.min(...boxes.map((r) => r.y)) + Math.max(...boxes.map((r) => r.y + r.h))) / 2;
      this.body.style.setProperty('--journey-mid', `${Math.round(middle)}px`);
    }
    const hub = rect(this.hub);
    this.links.innerHTML = cards
      .map((card, i) => {
        if (card.dataset.state !== 'on' || !hub.w) return '';
        const side = card.dataset.side as Side;
        const box = boxes[i]!;
        const { d, tip } = linkPath(side, box, hub);
        const from = side === 'from' ? { x: box.x + box.w, y: box.y + box.h / 2 } : { x: hub.x + hub.w, y: hub.y + hub.h / 2 };
        return `<path class="journey-link" d="${d}"/><path class="journey-arrow" d="M${tip.x - 11} ${tip.y - 7}L${tip.x} ${tip.y}L${tip.x - 11} ${tip.y + 7}Z"/><circle class="journey-dot" cx="${from.x}" cy="${from.y}" r="5"/>`;
      })
      .join('');
  }

  private showCard(el: HTMLButtonElement, card: JourneyCard): void {
    el.dataset.state = card.state;
    el.disabled = card.state === 'locked';
    el.setAttribute('aria-label', cardLabel(card));
    const mark = el.querySelector('.journey-mark')!;
    mark.textContent = card.state === 'off' ? tr('Relier') : card.state === 'locked' && card.id !== 'strava' ? tr('après Strava') : '';
  }

  private showRider({ rider, road }: Journey): void {
    this.rider.hidden = !rider;
    if (!rider) return;
    this.rider.textContent = '';
    const add = (className: string, text: string) => {
      const el = document.createElement('span');
      el.className = className;
      el.textContent = text;
      this.rider.append(el);
      return el;
    };
    add('journey-avatar', [...rider][0]!.toUpperCase()).setAttribute('aria-hidden', 'true');
    add('journey-name', rider);
    if (!road) return;
    add('journey-dot-road', '').dataset.tone = road.tone;
    add('journey-road', road.text);
  }
}
