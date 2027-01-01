/**
 * Le segment à l'écran : son bandeau dans l'encart de droite (le milieu reste à la route) et les repères de départ et
 * d'arrivée sur le profil du bas. Ne fait qu'afficher (segment-model.ts décide). Chargé avec le kit des segments, pas au
 * lancement.
 */
import { tr } from '../../shared/i18n/tr';
import type { ProfileMark } from './segment-marks';
import type { BoardRow, GapEntry, RecordIcon } from './segment-board';
import type { SegmentBanner } from './segment-model';
import './segment.css';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Le petit maillot (blanc à pois rouges, ou vert) et la coupe, avec leur nom pour les lecteurs d'écran. */
const JERSEY = 'M5 2 1 4.5l1.500 3L4 7v7h8V7l1.500.5 1.500-3L11 2c-.5 1.3-1.600 2-3 2S5.500 3.300 5 2Z';
const ICONS: Record<RecordIcon, [label: string, shape: string]> = {
  'jersey-polka': [tr('record du jour'), `<path d="${JERSEY}" fill="#fff" stroke="#14171A"/><g fill="#D32F2F"><circle cx="6" cy="7" r="1.200"/><circle cx="10" cy="9" r="1.200"/><circle cx="6.500" cy="11.500" r="1.200"/></g>`],
  'jersey-green': [tr('record du jour'), `<path d="${JERSEY}" fill="#1E9E4A" stroke="#14171A"/>`],
  cup: [tr('record général'), '<path d="M4 2h8v4a4 4 0 0 1-8 0ZM7 10h2v2h2v2H5v-2h2Z" fill="#F2B01E" stroke="#14171A"/><path d="M4 3H1.500c0 2.500 1 3.500 2.800 3.700M12 3h2.500c0 2.500-1 3.500-2.800 3.700" fill="none" stroke="#14171A"/>'],
};

const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] => {
  const out = document.createElement(tag);
  out.className = className;
  out.textContent = text;
  return out;
};

function icon(name: RecordIcon): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', ICONS[name][0]);
  svg.innerHTML = ICONS[name][1]; // dessins fixes d'ici, aucun texte reçu
  return svg;
}

/** Une ligne par détenteur : ses icônes, son nom, l'écart. Les noms viennent des autres : toujours en texte. */
function recordList(records: readonly GapEntry[]): HTMLUListElement {
  const list = element('ul', 'seg-records');
  list.append(
    ...records.map((r) => {
      const item = element('li', `seg-${r.tone}`);
      item.append(...r.icons.map(icon), element('span', 'seg-name', r.name), element('b', 'seg-delta', r.delta));
      return item;
    }),
  );
  return list;
}

function rowList(rows: readonly BoardRow[]): HTMLOListElement {
  const list = element('ol', 'seg-rows');
  list.append(
    ...rows.map((r) => {
      const item = element('li', `seg-${r.tone}${r.me ? ' seg-me' : ''}`);
      item.append(element('span', 'seg-rank-n', String(r.rank)), element('span', 'seg-name', r.name), element('b', 'seg-delta', r.delta));
      return item;
    }),
  );
  return list;
}

export class SegmentView {
  private readonly panel = document.createElement('section');
  private readonly title = document.createElement('strong');
  private readonly body = document.createElement('div');
  private readonly marks = document.createElementNS(SVG_NS, 'g');
  private readonly profile: SVGSVGElement | null;
  private shown = '';

  /** `hud` : le HUD (`#hud`), pour son profil ; `card` : l'encart de droite (`#near`). */
  constructor(hud: HTMLElement, card: HTMLElement) {
    this.panel.className = 'ride-segment';
    this.panel.setAttribute('role', 'status');
    this.panel.hidden = true;
    this.panel.append(this.title, this.body);
    this.panel.addEventListener('click', (e) => e.stopPropagation()); // l'encart change d'onglet au toucher : pas ici
    card.prepend(this.panel);
    this.profile = hud.querySelector('[data-h="routeSvg"]');
    this.profile?.append(this.marks);
  }

  show(banner: SegmentBanner | undefined): void {
    const key = banner ? JSON.stringify(banner) : '';
    if (key === this.shown) return;
    this.shown = key;
    this.panel.hidden = !banner;
    if (!banner) return;
    this.panel.dataset.tone = banner.tone;
    this.title.textContent = banner.title;
    this.panel.toggleAttribute('data-live', !!banner.rows);
    // La première ligne (le temps), puis le rang, les records et le classement, puis le reste.
    const [first, ...rest] = banner.lines.map((line) => element('p', '', line));
    this.body.replaceChildren(
      ...(first ? [first] : []),
      ...(banner.rank ? [element('p', 'seg-rank', banner.rank)] : []),
      ...(banner.records ? [recordList(banner.records)] : []),
      ...(banner.rows ? [rowList(banner.rows)] : []),
      ...rest,
    );
  }

  /** Départ et arrivée sur le profil de la route affichée. */
  mark(marks: readonly ProfileMark[]): void {
    const svg = this.profile;
    if (!svg) return;
    const width = Number(svg.getAttribute('width'));
    this.marks.replaceChildren(
      ...marks.map(({ name, at }) => {
        const diamond = document.createElementNS(SVG_NS, 'path');
        diamond.setAttribute('class', `seg-mark ${name}`);
        const x = Math.min(width - 7, Math.max(7, at * width)); // entier, même aux bords du profil
        diamond.setAttribute('d', `M${x.toFixed(1)} 1l6 6l-6 6l-6-6Z`);
        return diamond;
      }),
    );
  }
}
