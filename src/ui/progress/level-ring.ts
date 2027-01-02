import { tr } from '../../shared/i18n/tr';
import type { Level } from '../../domain/progress/level';

/** L'anneau d'un niveau : sa part parcourue en ocre brillant. Dessin issu de nos seuls nombres. */
const R = 43;
const ROUND = 2 * Math.PI * R;
let rings = 0;

export function levelRing(level: Level, stroke = 10): string {
  const id = `lv-shine-${++rings}`;
  const done = Math.max(0, Math.min(1, level.into / level.span)) * ROUND;
  return `<svg class="lv-svg" viewBox="0 0 100 100" aria-hidden="true">
<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFE45C"/><stop offset="0.5" stop-color="#FFC21A"/><stop offset="1" stop-color="#FF9F00"/></linearGradient></defs>
<circle class="lv-track" cx="50" cy="50" r="${R}" stroke-width="${stroke}"/>
${done > 0 ? `<circle class="lv-done" cx="50" cy="50" r="${R}" stroke="url(#${id})" stroke-width="${stroke}" stroke-dasharray="${done.toFixed(1)} ${ROUND.toFixed(1)}" transform="rotate(-90 50 50)"/>` : ''}
</svg>`;
}

/** L'anneau avec « NIVEAU n » en son cœur. */
export function levelMedal(level: Level): string {
  return `${levelRing(level)}<span class="lv-core"><small>${tr('Niveau')}</small><b>${Math.trunc(level.level)}</b></span>`;
}
