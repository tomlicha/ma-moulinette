/**
 * Les textes de l'application dans la langue de la page. Le texte français sert de clé : `tr('Brancher')`. Sur `/en/`, un
 * script placé avant l'application pose le dictionnaire (tools/i18n/vite.ts) ; en français, il n'y en a pas.
 */
import type { Lang } from './lang.ts';

export type Dictionary = Readonly<Record<string, string>>;

declare global {
  var __mmLang: { lang: Lang; dict: Dictionary } | undefined;
}

const LOCALES: Readonly<Record<Lang, string>> = { fr: 'fr-FR', en: 'en-GB', de: 'de-DE', es: 'es-ES' };

export const language = (): Lang => globalThis.__mmLang?.lang ?? 'fr';
/** Pour `Intl` et `toLocale…` : dates, heures, nombres. */
export const locale = (): string => LOCALES[language()];

/** `text` traduit, ses `{noms}` remplacés par `values`. Le premier argument est toujours écrit en toutes lettres : le test de complétude le lit dans le code. */
export function tr(text: string, values?: Readonly<Record<string, string | number>>): string {
  const out = globalThis.__mmLang?.dict[text] ?? text;
  return values ? out.replace(/\{(\w+)\}/g, (hole, name: string) => String(values[name] ?? hole)) : out;
}

/** La forme qui convient à `count`, `{n}` compris : `trn(n, '{n} sortie', '{n} sorties')`. */
export function trn(count: number, one: string, other: string, values?: Readonly<Record<string, string | number>>): string {
  const rule = new Intl.PluralRules(locale()).select(count);
  return tr(rule === 'one' ? one : other, { n: count, ...values });
}

/** Un nombre déjà arrondi (`toFixed`) avec le séparateur décimal de la langue. */
export const decimalMark = (fixed: string): string => (language() === 'en' ? fixed : fixed.replace('.', ','));
