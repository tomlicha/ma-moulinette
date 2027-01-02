import { language } from '../../shared/i18n/tr';
import type { EntryArt, EntryIcon, EntryKind, WhatsNewEntry } from './entries';
import { newestId, selectForCard } from './unseen';

/** Combien de nouveautés l'invitation à mettre à jour détaille (le héros et trois « Et aussi ») ; le reste se compte, et se lit dans le journal. */
export const INCOMING_SHOWN = 4;

/** Ce que la nouvelle version apporte, tel que l'invitation à mettre à jour le présente. */
export interface Incoming {
  /** La vedette d'abord, puis les plus récentes. */
  shown: WhatsNewEntry[];
  /** Combien il y en a en tout, celles détaillées comprises. */
  total: number;
  /** Le repère à poser quand le cycliste met à jour : ces nouveautés lui ont été présentées. */
  newestId: string;
}

const isText = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

/** Une entrée venue du réseau, réduite à ce qui s'affiche ; `undefined` si elle est mal formée. */
function parse(raw: unknown): WhatsNewEntry | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const { id, kind, icon, art, featured, i18n, ...french } = raw as Record<string, unknown>;
  // La nouveauté est annoncée par la page d'avant : ses traductions voyagent avec elle (tools/news/).
  const local = (i18n as Record<string, { title?: unknown; text?: unknown } | undefined> | undefined)?.[language()];
  const title = isText(local?.title) ? local.title : french.title;
  const text = isText(local?.text) ? local.text : french.text;
  if (!isText(id) || !isText(title) || !isText(text) || !isText(icon)) return undefined;
  const k: EntryKind = kind === 'new' ? 'new' : 'improved';
  return { id, kind: k, title, text, icon: icon as EntryIcon, ...(isText(art) && { art: art as EntryArt }), featured: featured === true };
}

/**
 * Ce qu'il faut annoncer avant la mise à jour, à partir du catalogue publié : les entrées que cette version ne connaît pas
 * (quel que soit leur ordre dans la journée) et celles pas encore présentées au cycliste. Mêmes plafonds d'âge et de nombre
 * que la carte. `undefined` : rien à annoncer, ou catalogue illisible.
 */
export function incomingNews(published: unknown, known: readonly WhatsNewEntry[], announced: string | undefined, now: number): Incoming | undefined {
  if (!Array.isArray(published)) return undefined;
  const knownIds = new Set(known.map((e) => e.id));
  const entries = published.flatMap((raw) => parse(raw) ?? []);
  const fresh = entries.filter((e) => !knownIds.has(e.id) || (announced !== undefined && e.id > announced));
  const selection = selectForCard(fresh, undefined, now);
  if (!selection) return undefined;
  return {
    shown: [selection.featured, ...selection.rest].slice(0, INCOMING_SHOWN),
    total: selection.total,
    newestId: newestId(entries)!,
  };
}
