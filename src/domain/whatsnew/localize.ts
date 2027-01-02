/**
 * Le catalogue dans la langue du cycliste (docs/superpowers/specs/2026-12-31-langues-design.md) : hors français, le
 * journal commence avec l'arrivée des langues ; les entrées plus anciennes ne s'affichent qu'en français.
 */
import type { Lang } from '../../shared/i18n/lang.ts';
import type { WhatsNewEntry } from './entries.ts';

export function localizeNews(entries: readonly WhatsNewEntry[], lang: Lang): WhatsNewEntry[] {
  if (lang === 'fr') return [...entries];
  return entries.flatMap((entry) => {
    const words = entry.i18n?.[lang];
    if (!words) return [];
    const target = entry.target && { ...entry.target, label: words.target ?? entry.target.label };
    return [{ ...entry, title: words.title, text: words.text, ...(target && { target }) }];
  });
}
