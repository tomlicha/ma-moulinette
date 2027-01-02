/** La fenêtre du Hall of fame : elle affiche un état et signale ce qu'on touche. Les noms sont posés en texte seul. */
import { tr } from '../../shared/i18n/tr';
import type { HallState } from '../../app/hall-of-fame';
import type { SegmentKind } from '../../domain/segments/catalog';
import type { SegmentsResponse } from '../../infra/net/segments';
import { hallModel, type HallModel } from './hall-model';
import './hall.css';

const MESSAGES = {
  loading: tr('Chargement des records…'),
  visitor: tr('Connecte-toi avec Strava pour voir les records.'),
  error: tr('Les records ne répondent pas.'),
} as const;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

const ICONS: Record<SegmentKind, [className: string, label: string]> = { climb: ['polka', tr('Montée')], sprint: ['green', tr('Sprint')], lap: ['lap', tr('Tour complet')], bend: ['bend', tr('Virage')], sector: ['sector', tr('Secteur')], descent: ['descent', tr('Descente')], 'round-trip': ['round-trip', tr('Aller-retour')] };

/** Un petit maillot : à pois pour les montées, vert pour les sprints ; sans maillot, un damier pour un tour, un panneau pour un virage, un secteur ou une descente. */
function jersey(kind: SegmentKind): HTMLElement {
  const [className, label] = ICONS[kind];
  const icon = el('span', `hall-jersey ${className}`);
  icon.setAttribute('role', 'img');
  icon.setAttribute('aria-label', label);
  return icon;
}

export class HallScreen {
  private readonly body = el('div', 'hall-body');
  /** La réponse dont la liste est dessinée : choisir un segment ne la reconstruit pas (le défilement reste). */
  private listed: SegmentsResponse | undefined;
  private detail = el('section', 'hall-detail');

  constructor(
    private readonly dialog: HTMLDialogElement,
    private readonly on: { select(segmentId: string): void; retry(): void; close(): void },
  ) {
    const card = el('div', 'rider-card hall-card');
    const head = el('header', 'hall-head');
    const title = el('h2', '', 'Hall of fame');
    title.id = 'hall-title';
    const cross = el('button', 'hall-cross', '×');
    cross.type = 'button';
    cross.setAttribute('aria-label', tr('Fermer'));
    cross.addEventListener('click', () => this.dialog.close());
    head.append(title, cross);
    card.append(head, this.body);
    dialog.replaceChildren(card);
    dialog.addEventListener('close', () => this.on.close());
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) dialog.close();
    });
  }

  open(): void {
    if (!this.dialog.open) this.dialog.showModal();
  }

  close(): void {
    if (this.dialog.open) this.dialog.close();
  }

  show(state: HallState): void {
    if (state.status !== 'ready') {
      this.listed = undefined;
      const message = el('p', 'hall-message', MESSAGES[state.status]);
      message.setAttribute('role', 'status');
      this.body.replaceChildren(message);
      if (state.status === 'error') {
        const again = el('button', 'hall-retry', tr('Réessayer'));
        again.type = 'button';
        again.addEventListener('click', () => this.on.retry());
        this.body.append(again);
      }
      return;
    }
    const model = hallModel(state.response, state.selectedId);
    if (this.listed !== state.response) {
      this.listed = state.response;
      this.detail = el('section', 'hall-detail');
      this.detail.setAttribute('aria-live', 'polite');
      const columns = el('div', 'hall-columns');
      columns.append(this.list(model), this.detail);
      this.body.replaceChildren(this.wearers(model), columns);
    }
    for (const b of this.body.querySelectorAll<HTMLButtonElement>('[data-segment]')) b.setAttribute('aria-pressed', String(b.dataset.segment === model.detail?.id));
    this.top(model.detail);
  }

  private wearers({ wearers }: HallModel): HTMLElement {
    const row = el('ul', 'hall-wearers');
    for (const { kind, names } of wearers) {
      const item = el('li');
      const text = el('span');
      text.append(el('small', '', kind === 'polka' ? tr('Maillot à pois') : tr('Maillot vert')), el('b', '', names.join(', ') || tr('Personne pour l’instant')));
      const icon = jersey(kind === 'polka' ? 'climb' : 'sprint');
      // Sur téléphone, le libellé est masqué : le maillot le dit.
      icon.setAttribute('aria-label', kind === 'polka' ? tr('Maillot à pois') : tr('Maillot vert'));
      item.append(icon, text);
      row.append(item);
    }
    return row;
  }

  private list({ areas }: HallModel): HTMLElement {
    const nav = el('nav', 'hall-list');
    nav.setAttribute('aria-label', tr('Segments'));
    for (const area of areas) {
      nav.append(el('h3', '', area.name));
      for (const segment of area.segments) {
        const button = el('button', 'hall-segment');
        button.type = 'button';
        button.dataset.segment = segment.id;
        button.append(jersey(segment.kind), el('b', '', segment.name), el('span', 'hall-figures', segment.summary), el('span', 'hall-day', segment.dayRecord));
        button.addEventListener('click', () => this.on.select(segment.id));
        nav.append(button);
      }
    }
    return nav;
  }

  private top(detail: HallModel['detail']): void {
    if (!detail) return this.detail.replaceChildren();
    const head = el('h3', '', detail.title);
    const figures = el('p', 'hall-figures', tr('{summary} · records de tous les temps', { summary: detail.summary }));
    if (!detail.rows.length) return this.detail.replaceChildren(head, figures, el('p', 'hall-message', tr('Premier temps à poser')));
    const rows = el('ol', 'hall-rows');
    for (const row of detail.rows) {
      const item = el('li', row.me ? 'me' : '');
      const name = el('span', 'hall-name', row.name);
      if (row.me) name.append(el('em', '', tr('toi')));
      item.append(el('span', 'hall-rank', String(row.rank)), name, el('span', 'hall-time', row.time), el('span', 'hall-date', row.date));
      rows.append(item);
    }
    this.detail.replaceChildren(head, figures, rows);
  }
}
