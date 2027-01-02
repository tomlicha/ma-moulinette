# Allemand

Sort après l'anglais (lot 4). État commun et étapes de publication : [les langues](README.md).

| | |
|---|---|
| Adresse prévue | `/de/` |
| Formats | `de-DE`, virgule décimale, rangs « 1. » ; km et kg |
| Dictionnaire | [`de.json`](../../src/shared/i18n/de.json), environ 2 150 textes (traduits depuis l'anglais) |
| Essai | `MM_LANGUES=de npm run build` |

## Traduit

- Le dictionnaire des écrans.
- Les guides, les pages légales et la page hors ligne : [`docs/i18n-pages/de/`](../i18n-pages/de/), pas encore servis.

## Vérifié

- `tools/i18n/drafts.test.ts` : les `{valeurs}` et les balises sont celles du français.
- Accueil vu sous Chromium (ordinateur, iPhone 13 en paysage). **Pas vus** : les autres écrans, les pages traduites, WebKit.

## Reste, propre à l'allemand

- **Compléter le dictionnaire** : il lui manque une dizaine de textes présents en anglais (liste des coureurs en ligne,
  casques de chrono). La CI ne vérifie pas encore sa complétude : au moment de publier, ajouter `de` à `TRANSLATING` et
  traduire ce qui manque.
- **Messages du serveur** : ajouter `de` aux `DICTIONARIES` de [`worker/language.ts`](../../worker/language.ts).
- Mise en page : l'allemand est long ; « Einstellungen » est très juste dans l'en-tête sur téléphone.
- Relecture par un germanophone.
- Vérifier les noms de menus de Strava dans les textes.
- Portée juridique des pages légales hors du Québec et de la France.
