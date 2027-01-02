/**
 * Quelle langue à l'arrivée ? (docs/superpowers/specs/2026-12-31-langues-design.md) La langue suit l'adresse : `/` en
 * français, `/en/`, `/de/`, `/es/`. Dans le navigateur, rien ne bascule tout seul : on propose. Application installée ou
 * coquille iPad / iPhone : on suit l'appareil. Un choix fait (Réglages → Langue, ou la proposition acceptée) l'emporte.
 */
import { LANGS, type Lang } from '../../shared/i18n/lang.ts';

export interface Arrival {
  /** La langue de l'adresse. */
  page: Lang;
  chosen: Lang | undefined;
  /** Les langues de l'appareil, préférée d'abord (`navigator.languages`). */
  device: readonly string[];
  installed: boolean;
  /** La proposition a déjà été refusée. */
  declined: boolean;
}

/** `go` : partir à l'adresse de cette langue ; `offer` : la proposer. */
export type ArrivalDecision = { go: Lang } | { offer: Lang } | undefined;

export const isLang = (value: unknown): value is Lang => (LANGS as readonly unknown[]).includes(value);

export function pathLanguage(path: string): Lang {
  const first = path.split('/')[1];
  return isLang(first) ? first : 'fr';
}

export function deviceLanguage(languages: readonly string[]): Lang | undefined {
  return languages.map((tag) => tag.toLowerCase().split('-')[0]).find(isLang);
}

export function onArrival({ page, chosen, device, installed, declined }: Arrival): ArrivalDecision {
  if (chosen) return chosen === page ? undefined : { go: chosen };
  if (page !== 'fr') return undefined;
  const lang = deviceLanguage(device);
  if (!lang || lang === 'fr') return undefined;
  if (installed) return { go: lang };
  return declined ? undefined : { offer: lang };
}
