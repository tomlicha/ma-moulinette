# Espagnol

Sort après l'anglais (lot 4). État commun et étapes de publication : [les langues](README.md).

| | |
|---|---|
| Adresse prévue | `/es/` |
| Formats | `es-ES`, virgule décimale, rangs « 1.º » ; km et kg |
| Dictionnaire | [`es.json`](../../src/shared/i18n/es.json), environ 2 150 textes (traduits depuis l'anglais) |
| Essai | `MM_LANGUES=es npm run build` |

## Traduit

- Le dictionnaire des écrans.
- Les guides, les pages légales et la page hors ligne : [`docs/i18n-pages/es/`](../i18n-pages/es/), pas encore servis.

## Vérifié

- `tools/i18n/drafts.test.ts` : les `{valeurs}` et les balises sont celles du français.
- Accueil vu sous Chromium (ordinateur, iPhone 13 en paysage). **Pas vus** : les autres écrans, les pages traduites, WebKit.

## Reste, propre à l'espagnol

- **Compléter le dictionnaire** : il lui manque une dizaine de textes présents en anglais (liste des coureurs en ligne,
  casques de chrono). La CI ne vérifie pas encore sa complétude : au moment de publier, ajouter `es` à `TRANSLATING` et
  traduire ce qui manque.
- **Messages du serveur** : ajouter `es` aux `DICTIONARIES` de [`worker/language.ts`](../../worker/language.ts).
- Relecture par un hispanophone.
- Vérifier les noms de menus de Strava dans les textes.
- Portée juridique des pages légales hors du Québec et de la France.
