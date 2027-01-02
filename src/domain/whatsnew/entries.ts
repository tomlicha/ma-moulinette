/**
 * Catalogue des nouveautés montrées à l'utilisateur (docs/design/nouveautes.md).
 *
 * **Seulement ce qui est utile à l'utilisateur** : une chose qu'il voit, qu'il peut faire de nouveau, ou qu'il ressent à
 * l'usage. Ni refonte interne, ni test, ni CI, ni doc. Une entrée par fonction (pas une par commit), dite par ce que le
 * cycliste y gagne. Écrit à la main.
 *
 * **Un fichier par entrée** dans `catalog/`, pour que deux branches ne touchent jamais les mêmes lignes. Le nom du
 * fichier est l'`id` : il commence par la date (`AAAA-MM-JJ-nom`), les ids se comparent comme du texte, et le plus grand
 * est le plus récent. La liste est triée ici. Un id ne change jamais, donc le fichier n'est jamais renommé (corriger un
 * texte ne ré-annonce rien) ; il suit la règle des identifiants de la synchronisation (`[A-Za-z0-9_-]`, 64 caractères au
 * plus).
 */

import type { Lang } from '../../shared/i18n/lang';

export type EntryKind = 'new' | 'improved';

/** Petite icône de l'entrée (la vue la dessine). */
export type EntryIcon = 'route' | 'track' | 'map' | 'sync' | 'sun' | 'home' | 'pause' | 'layers' | 'people' | 'run';

/** Illustration du héros et de la vignette du journal (la vue la dessine). */
export type EntryArt = 'rainbow' | 'velodrome' | 'map' | 'home';

/** Les écrans où « Essayer » peut mener. */
export type EntryView = 'accueil' | 'sortie' | 'seances' | 'appareils';

export interface WhatsNewEntry {
  id: string;
  kind: EntryKind;
  title: string;
  /** Une phrase pour la carte, jusqu'à deux pour le journal. */
  text: string;
  icon: EntryIcon;
  /** Au plus une par lot de dates voisines : elle devient le héros de la carte. À défaut, l'entrée la plus récente. */
  featured?: boolean;
  art?: EntryArt;
  /** Où mène « Essayer ». */
  target?: { view: EntryView; label: string };
  /** Les mêmes mots dans les autres langues (`target` : le libellé du bouton) ; voir localize.ts. */
  i18n?: Partial<Record<Exclude<Lang, 'fr'>, { title: string; text: string; target?: string }>>;
}

/**
 * Repère des utilisateurs qui existaient avant cette fonction : ils voient le récap de tout ce qui est plus récent. Ce
 * n'est pas une entrée ; il se compare comme les ids (« 2026-11-16 » < « 2026-11-17-… »).
 */
export const LEGACY_BASELINE = '2026-11-16';

/** Ce qu'écrit un fichier de `catalog/` : l'entrée sans son `id`. */
export type CatalogEntry = Omit<WhatsNewEntry, 'id'>;

const files = import.meta.glob<CatalogEntry>('./catalog/*.ts', { eager: true, import: 'default' });

export const WHATS_NEW: readonly WhatsNewEntry[] = Object.entries(files)
  .map(([path, entry]) => ({ id: path.slice('./catalog/'.length, -'.ts'.length), ...entry }))
  .sort((a, b) => (a.id < b.id ? -1 : 1));
