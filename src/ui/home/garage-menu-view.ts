import './garage-menu.css';
import { menuLabel, menuSigns, type MenuEntry, type MenuFacts } from './garage-menu-model';

/** Les lignes du panneau « Réglages ». */
export type SettingsRow = 'accounts' | 'devices' | 'news' | 'classic';

/**
 * Le menu du garage, en haut à droite, et son panneau « Réglages » (docs/design/accueil-garage.md) : ils sont dans la page,
 * cachés jusqu'à ce que le garage soit chargé. Une Vue : elle signale l'entrée ou la ligne touchée.
 */
export class GarageMenuView {
  private readonly entries = new Map<MenuEntry, HTMLButtonElement>();

  constructor(
    nav: HTMLElement,
    private readonly settings: HTMLElement,
    on: { entry(entry: MenuEntry, from: HTMLElement): void; row(row: SettingsRow): void },
  ) {
    for (const b of nav.querySelectorAll<HTMLButtonElement>('[data-menu]')) {
      const entry = b.dataset.menu as MenuEntry;
      this.entries.set(entry, b);
      b.addEventListener('click', () => on.entry(entry, b));
    }
    for (const b of settings.querySelectorAll<HTMLButtonElement>('[data-row]')) b.addEventListener('click', () => on.row(b.dataset.row as SettingsRow));
    nav.hidden = false;
  }

  button(entry: MenuEntry): HTMLButtonElement {
    return this.entries.get(entry)!;
  }

  render(facts: MenuFacts): void {
    const signs = menuSigns(facts);
    for (const [entry, b] of this.entries) {
      const sign = signs[entry];
      b.setAttribute('aria-label', menuLabel(entry, sign));
      b.toggleAttribute('data-dot', !!sign.dot);
      if (sign.tone) b.dataset.tone = sign.tone;
      // N'écrit que ce qui change : Safari perd le clic d'un bouton dont le texte est réécrit pendant l'appui.
      const i = b.querySelector('i')!;
      if (i.textContent !== (sign.badge ?? '')) i.textContent = sign.badge ?? '';
    }
    this.settings.querySelector('[data-row="news"]')!.toggleAttribute('data-dot', facts.news);
  }
}
