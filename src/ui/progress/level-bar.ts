import { tr, trn } from '../../shared/i18n/tr';
import './level-bar.css';
import type { Level } from '../../domain/progress/level';

/**
 * La barre du niveau en haut du bloc central du HUD (docs/design/hud.md) : le niveau, la part faite, le suivant et les
 * points qui manquent. Quand le niveau monte, elle se remplit avant de montrer le nouveau.
 */
export const FILL_MS = 600;

export interface BarText {
  from: string;
  to: string;
  left: string;
  /** Part du niveau déjà faite, de 0 à 1. */
  share: number;
}

export function barText(level: Level): BarText {
  return {
    from: tr('Niv. {level}', { level: level.level }),
    to: tr('Niv. {level}', { level: level.level + 1 }),
    left: trn(level.span - level.into, '{n} pt', '{n} pts'),
    share: Math.max(0, Math.min(1, level.into / level.span)),
  };
}

// Gabarit statique : les valeurs sont posées ensuite par textContent.
const TEMPLATE = `<b data-lv="from"></b><span class="hl-track"><i data-lv="fill"></i></span><b data-lv="to"></b><span data-lv="left"></span>`;

export class LevelBar {
  private readonly root = document.createElement('div');
  private shown: Level | undefined;
  private filling: ReturnType<typeof setTimeout> | undefined;

  constructor(panel: HTMLElement) {
    this.root.className = 'hud-level';
    this.root.setAttribute('role', 'progressbar');
    this.root.setAttribute('aria-valuemin', '0');
    this.root.innerHTML = TEMPLATE;
    panel.prepend(this.root);
  }

  show(level: Level): void {
    const before = this.shown;
    this.shown = level;
    if (before && level.level > before.level) {
      this.el('fill').style.width = '100%';
      clearTimeout(this.filling);
      this.filling = setTimeout(() => this.paint(true), FILL_MS);
      return;
    }
    // Pendant le remplissage, le nouveau total attend son tour ; un niveau qui redescend (autre compte) s'affiche aussitôt.
    if (this.filling !== undefined && before && level.level === before.level) return;
    this.paint(!!before && level.level < before.level);
  }

  private paint(jump: boolean): void {
    clearTimeout(this.filling);
    this.filling = undefined;
    const level = this.shown!;
    const text = barText(level);
    const fill = this.el('fill');
    // Le nouveau niveau repart de sa part, sans revenir en arrière depuis la barre pleine.
    fill.style.transition = jump ? 'none' : '';
    fill.style.width = `${(text.share * 100).toFixed(1)}%`;
    if (jump) {
      void fill.offsetWidth;
      fill.style.transition = '';
    }
    for (const key of ['from', 'to', 'left'] as const) if (this.el(key).textContent !== text[key]) this.el(key).textContent = text[key];
    this.root.setAttribute('aria-valuemax', String(level.span));
    this.root.setAttribute('aria-valuenow', String(level.into));
    this.root.setAttribute('aria-label', tr('Niveau {level}, {left} avant le niveau {next}', { level: level.level, left: text.left, next: level.level + 1 }));
  }

  private el(key: string): HTMLElement {
    return this.root.querySelector<HTMLElement>(`[data-lv="${key}"]`)!;
  }
}
