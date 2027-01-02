# Les langues

Le français est la langue source : ses textes sont les clés des dictionnaires. Conception et lots :
[spécification](../superpowers/specs/2026-12-31-langues-design.md). Règle pour tout nouveau texte : `CLAUDE.md`,
« Langues ».

État de `main` au 2 janvier 2027 : **aucune langue n'est publiée**, l'application en ligne est en français.

| Langue | Fiche | Dictionnaire | Complétude vérifiée par la CI | Publiée |
|---|---|---|---|---|
| Anglais | [anglais.md](anglais.md) | `src/shared/i18n/en.json` | Oui | Non |
| Allemand | [allemand.md](allemand.md) | `src/shared/i18n/de.json` | Non | Non |
| Espagnol | [espagnol.md](espagnol.md) | `src/shared/i18n/es.json` | Non | Non |

## En place pour les trois

- `tr`, `trn`, `ordinal`, `decimalMark`, `locale` ([`tr.ts`](../../src/shared/i18n/tr.ts)).
- Au build, une page `/<langue>/index.html` avec son dictionnaire, pour les langues de `PUBLISHED`
  ([`lang.ts`](../../src/shared/i18n/lang.ts)) ou de `MM_LANGUES` ([`tools/i18n/vite.ts`](../../tools/i18n/vite.ts)).
- Les [guides, pages légales et page hors ligne traduits](../i18n-pages/README.md), pas encore servis.

## À faire avant de publier une langue (lot 3)

Commun aux trois :

- Fusionner les deux dernières PR du lot 2 : [#434](https://github.com/tomlicha/ma-moulinette/pull/434) (écran
  « Nouveautés », importations de séances, réponses du serveur) et
  [#438](https://github.com/tomlicha/ma-moulinette/pull/438) (derniers petits textes). Tant qu'elles sont ouvertes, ces
  textes restent en français.
- Service worker : il répond l'`index.html` français à toute navigation ; `/<langue>/` doit avoir sa propre page en cache.
- Balises `hreflang`, sitemap, manifeste, JSON-LD et liens vers les guides.
- Déplacer les pages de `docs/i18n-pages/<langue>/` dans `public/<langue>/`.
- La proposition à un toucher (« Use in English? ») et le réglage de la langue.
- Page Confidentialité : dire le cookie de langue `mm_lang` qu'apporte #434.
- Demandes d'autorisation de l'app iPad / iPhone (`ios/App/App/Info.plist`) : en français seulement.
- Tests : langue fixée dans les e2e et scénario `langues` sur les cinq appareils.

Ne se traduisent pas (choix de la spécification) : les nouveautés déjà publiées, les vrais noms de lieux, ce que les
cyclistes écrivent, la fiche App Store, les journaux techniques et la documentation du dépôt.
