# Anglais

Première langue à sortir. État commun et étapes de publication : [les langues](README.md).

| | |
|---|---|
| Adresse prévue | `/en/` |
| Formats | `en-GB` : « 31 December », point décimal, rangs « 1st », « 2nd » ; km et kg |
| Dictionnaire | [`en.json`](../../src/shared/i18n/en.json), environ 2 150 textes |
| Essai | `MM_LANGUES=en npm run build` |

## Traduit

- Les écrans de l'application (lot 2), dont l'écran « Nouveautés » et les importations de séances.
- Les messages du serveur et les pages de retour de connexion (Strava, intervals.icu, Nolio, Garmin).
- Les routes, parcours et segments inventés (« Col des Érables » devient « Maple Pass »).
- Les guides, les pages légales et la page hors ligne : [`docs/i18n-pages/en/`](../i18n-pages/en/), pas encore servis.

## Vérifié

- `tools/i18n/complete.test.ts` : rien ne manque, rien de trop. Tout nouveau texte doit arriver avec son anglais, sinon la
  CI échoue.
- Parcours automatique des écrans en anglais : hors anciennes nouveautés, seul « GP de Montréal », un nom de lieu, reste
  en français.
- Page de retour Strava essayée avec `wrangler dev` : française sans cookie, anglaise avec `mm_lang=en`.
- **Pas vérifié** : sur un vrai appareil.

## Reste, propre à l'anglais

- Relecture par un anglophone.
- Vérifier les noms de menus de Strava dans les textes.
- Portée juridique des pages légales hors du Québec et de la France.
