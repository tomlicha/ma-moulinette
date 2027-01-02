/** Les langues de l'application (docs/superpowers/specs/2026-12-31-langues-design.md). Le français est la source : ses textes sont les clés. */
export const LANGS = ['fr', 'en', 'de', 'es'] as const;
export type Lang = (typeof LANGS)[number];

/** Langues dont tout texte, passé à `tr` ou écrit dans index.html, doit être traduit (tools/i18n/complete.test.ts). */
export const TRANSLATING: readonly Exclude<Lang, 'fr'>[] = ['en', 'de', 'es'];
/** Cookie par lequel la page annonce sa langue au serveur, quand elle n'est pas en français (worker/language.ts). */
export const LANG_COOKIE = 'mm_lang';
/** Langues servies à leur adresse (`/en/`…) : aucune tant qu'elle n'est pas complète. */
export const PUBLISHED: readonly Exclude<Lang, 'fr'>[] = ['en', 'de', 'es'];
/** Chaque langue dans ses propres mots, comme on la choisit (jamais traduit). */
export const LANG_NAMES: Readonly<Record<Lang, string>> = { fr: 'Français', en: 'English', de: 'Deutsch', es: 'Español' };
/** L'adresse de l'application dans cette langue. */
export const addressOf = (lang: Lang): string => (lang === 'fr' ? '/' : `/${lang}/`);
