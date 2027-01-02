/**
 * Le catalogue dans la langue du cycliste (docs/superpowers/specs/2026-12-31-langues-design.md) : hors français, le
 * journal commence avec l'arrivée des langues. Les entrées d'avant, listées dans french-only.json (liste close, lue aussi
 * par la CI), ne s'affichent qu'en français ; les suivantes sont traduites par `tr` dans leur fichier.
 */
import type { Lang } from '../../shared/i18n/lang.ts';
import type { WhatsNewEntry } from './entries.ts';
import frenchOnly from './french-only.json';

const FRENCH_ONLY: ReadonlySet<string> = new Set(frenchOnly);

export function localizeNews(entries: readonly WhatsNewEntry[], lang: Lang): WhatsNewEntry[] {
  return lang === 'fr' ? [...entries] : entries.filter((entry) => !FRENCH_ONLY.has(entry.id));
}
