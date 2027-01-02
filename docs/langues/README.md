# Les langues

Le français est la langue source : ses textes sont les clés des dictionnaires. Conception et lots :
[spécification](../superpowers/specs/2026-12-31-langues-design.md). Règle pour tout nouveau texte : `CLAUDE.md`,
« Langues ».

État au 2 janvier 2027 : **l'anglais, l'allemand et l'espagnol sont publiés** avec le français.

| Langue | Adresse | Fiche | Dictionnaire |
|---|---|---|---|
| Anglais | `/en/` | [anglais.md](anglais.md) | `src/shared/i18n/en.json` |
| Allemand | `/de/` | [allemand.md](allemand.md) | `src/shared/i18n/de.json` |
| Espagnol | `/es/` | [espagnol.md](espagnol.md) | `src/shared/i18n/es.json` |

La CI vérifie la complétude des trois dictionnaires, leurs `{valeurs}`, les pages de chaque langue et les messages du
serveur.

## Comment ça marche

- `tr`, `trn`, `ordinal`, `decimalMark`, `locale` ([`tr.ts`](../../src/shared/i18n/tr.ts)).
- Au build, `/<langue>/index.html` avec son dictionnaire et son manifeste, pour les langues de `PUBLISHED`
  ([`lang.ts`](../../src/shared/i18n/lang.ts), [`tools/i18n/vite.ts`](../../tools/i18n/vite.ts)).
- Le choix : Réglages → Langue. Dans le navigateur, un appareil d'une autre langue se la voit proposer une fois ;
  l'application installée (iPad / iPhone, ajout à l'écran d'accueil) s'ouvre dans la langue de l'appareil
  ([`arrival.ts`](../../src/domain/language/arrival.ts)).
- Guides et pages légales : `public/<langue>/`, à des adresses traduites ([`pages.ts`](../../src/shared/i18n/pages.ts)).
- Hors ligne : chaque langue visitée garde sa page en cache ([`sw.js`](../../tools/offline/sw.js)).
- Le serveur répond dans la langue de la page : hors français, elle écrit le cookie `mm_lang`
  ([`language.ts`](../../src/infra/net/language.ts)), que le Worker lit à chaque requête
  ([`worker/language.ts`](../../worker/language.ts)).
- Nouveautés : chaque entrée porte son titre et son texte dans les trois langues ; les plus anciennes ne s'affichent
  qu'en français.
- Demandes d'autorisation de l'app iPad / iPhone : `ios/App/App/<langue>.lproj/InfoPlist.strings`.

## Reste à faire

- Relecture de chaque langue par quelqu'un qui la parle.
- Vérifier les noms de menus de Strava dans les textes.
- Portée juridique des pages légales hors du Québec et de la France (en Allemagne : mentions légales).
- À vérifier sur de vrais appareils : la langue de l'app iPad / iPhone (demande une nouvelle version pour les
  autorisations) et Safari.

Ne se traduisent pas (choix de la spécification) : les nouveautés publiées avant les langues, les vrais noms de lieux, ce
que les cyclistes écrivent, la fiche App Store, les journaux techniques et la documentation du dépôt. Restent aussi en
français les noms de groupes fabriqués par le serveur (« Séance de … », vus par tous les membres) et le nom du compte de
démonstration.
