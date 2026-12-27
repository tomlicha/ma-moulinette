/**
 * Le segment à l'écran : son bandeau dans l'encart de droite (le milieu reste à la route) et les repères de départ et
 * d'arrivée sur le profil du bas. Ne fait qu'afficher (segment-model.ts décide). Chargé avec le kit des segments, pas au
 * lancement.
 */
import type { ProfileMark } from './segment-marks';
import type { SegmentBanner } from './segment-model';
import './segment.css';

const SVG_NS = 'http://www.w3.org/2000/svg';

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
    this.body.replaceChildren(
      ...banner.lines.map((line) => {
        const p = document.createElement('p');
        p.textContent = line;
        return p;
      }),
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
