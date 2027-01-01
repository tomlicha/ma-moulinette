import { tr } from '../../shared/i18n/tr';
import './progress.css';
import type { Level } from '../../domain/progress/level';
import { levelRing } from './level-ring';
import { toNext } from './progress-text';

/**
 * La pastille du coureur de l'accueil, avec son niveau (maquette E) : l'anneau autour du portrait, « Niveau n » devant la
 * FTP et la masse, ce qui manque dessous. Sur téléphone, le portrait seul, son anneau et un jeton. Elle habille la pastille
 * existante sans la remplacer : le portrait et le résumé restent ceux que la fiche du coureur met à jour.
 */
export class LevelChip {
  private readonly ring: HTMLSpanElement;
  private readonly name: HTMLSpanElement;
  private readonly next: HTMLElement;
  private readonly badge: HTMLElement;

  constructor(private readonly chip: HTMLElement) {
    const portrait = chip.querySelector('img')!;
    const brief = chip.querySelector('span')!;
    const medal = document.createElement('span');
    medal.className = 'lv-portrait';
    this.ring = document.createElement('span');
    this.badge = document.createElement('i');
    this.badge.className = 'lv-badge';
    medal.append(portrait, this.ring, this.badge);
    const text = document.createElement('span');
    text.className = 'lv-text';
    const line = document.createElement('span');
    line.className = 'lv-line';
    this.name = document.createElement('span');
    brief.classList.add('lv-brief');
    line.append(this.name, brief);
    this.next = document.createElement('small');
    text.append(line, this.next);
    chip.classList.add('chip-level');
    chip.append(medal, text);
  }

  show(level: Level): void {
    this.ring.innerHTML = levelRing(level, 11); // dessin issu de nos seuls nombres
    this.name.textContent = tr('Niveau {level}', { level: level.level });
    this.next.textContent = toNext(level);
    this.badge.textContent = String(level.level);
    this.chip.setAttribute('aria-label', tr('Ma progression : niveau {level}, {next}', { level: level.level, next: toNext(level) }));
  }
}
