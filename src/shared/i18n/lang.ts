/** Les langues de l'application (docs/superpowers/specs/2026-12-31-langues-design.md). Le français est la source : ses textes sont les clés. */
export const LANGS = ['fr', 'en', 'de', 'es'] as const;
export type Lang = (typeof LANGS)[number];

/** Langues dont tout texte, passé à `tr` ou écrit dans index.html, doit être traduit (tools/i18n/complete.test.ts). */
export const TRANSLATING: readonly Exclude<Lang, 'fr'>[] = ['en'];
/** Langues servies à leur adresse (`/en/`…) : aucune tant qu'elle n'est pas complète. */
export const PUBLISHED: readonly Exclude<Lang, 'fr'>[] = [];
