# Consignes pour Claude

## Architecture : couches et classes à responsabilité unique

Le code de `src/` est rangé en couches (`shared < domain < infra < app < ui, render`) : une couche n'importe que des couches inférieures, vérifié par ESLint. Voir [docs/architecture.md](docs/architecture.md). Pour tout nouveau code :

- **Ne rien ajouter à `src/main.ts`** (4 lignes : il appelle `composeApp()`). La logique va dans une classe de `src/app/` (orchestration), `src/domain/` (règles pures, sans DOM) ou `src/infra/` (Bluetooth, réseau, stockage). Un nouvel objet à créer et à brancher va dans le module de `src/composition/` de son ensemble, jamais dans `main.ts` ; l'ordre des modules (`composition/index.ts`) compte, voir [docs/architecture.md](docs/architecture.md).
- Une classe, une responsabilité ; horloge, stockage et réseau injectés par le constructeur ; un test à côté.
- Une Vue (`src/ui/<écran>/`) affiche et signale des intentions, sans règle métier.

## Attendre : jamais de `sleep`

**Pas de `sleep` pour attendre** (consigne de Tom). Une commande longue (modèles 3D, build) part en arrière-plan (`run_in_background`) : la notification de fin fait reprendre ; d'ici là, avancer sur autre chose ou terminer le tour. Le hook [`tools/hooks/no-sleep.mjs`](tools/hooks/no-sleep.mjs) (`.claude/settings.json`) refuse un `sleep` de plus de 5 s hors d'une boucle.

## Nouveautés : une entrée pour chaque fonctionnalité utile à l'utilisateur

L'écran « Nouveautés » (carte après une mise à jour, journal sur l'accueil) lit un catalogue écrit à la main, **un fichier par entrée** dans [`src/domain/whatsnew/catalog/`](src/domain/whatsnew/catalog/). Spec : [docs/design/nouveautes.md](docs/design/nouveautes.md). **Quand un changement apporte à l'utilisateur quelque chose qu'il voit, peut faire de nouveau ou ressent à l'usage** (nouvelle fonction, écran ou parcours, comportement qui change, amélioration visible, réglage qui suit le compte), **ajoute son fichier dans ce dossier, dans le même changement**, avant de commiter ou d'ouvrir la PR.

- Le fichier s'appelle `AAAA-MM-JJ-nom-court.ts` (la date du jour) : ce nom est l'`id`, il ne change jamais ensuite, et la liste se trie toute seule (rien à ajouter ailleurs). Il exporte par défaut l'entrée, sans `id`, avec `satisfies CatalogEntry`.
- `title`, `text` et le `label` de `target` s'écrivent avec `tr('…')` (`import { tr } from '../../../shared/i18n/tr';`) et se traduisent dans `en.json`, `de.json` et `es.json` : la CI refuse une nouvelle entrée sans ses trois traductions. Les entrées d'avant cette règle (`src/domain/whatsnew/french-only.json`, liste close) ne s'affichent qu'en français.
- `kind` : `new` ou `improved`. `title` court ; `text` : une phrase qui dit **ce que le cycliste y gagne**, avec ses mots à lui (« elle s'affiche 250 m avant chaque intersection »), jamais ce que le code a fait. `icon` obligatoire ; `art` et `target` (où mène « Essayer ») si utiles ; `featured` seulement pour la plus marquante d'un lot.
- **Une entrée par fonction, pas par commit.** Si la fonction évolue avant d'être livrée, on modifie son entrée.
- **Pas d'entrée** pour : refonte interne (découpage du code, `main.ts`, classes extraites), tests, CI, déploiement, outillage, docs, dépendances, correction que personne n'aurait remarquée, performance qui ne se sent pas. Test : *un cycliste qui n'a jamais vu le code s'en apercevrait-il ?* Sinon, aucune entrée.
- Dis-le dans ton compte rendu : « entrée de nouveauté ajoutée : … », ou « pas d'entrée : changement interne ». Les tests de `src/domain/whatsnew`, joués par la CI, vérifient l'ordre, les ids, les champs, et refusent le jargon de développeur.

## Langues : tout texte visible passe par `tr`

L'application est publiée en français, anglais, allemand et espagnol ([état](docs/langues/README.md), [design](docs/superpowers/specs/2026-12-31-langues-design.md)). **Tout nouveau texte que le cycliste lit** s'écrit en français dans `tr('…')` ou `trn(n, '…', '…')` ([`src/shared/i18n/tr.ts`](src/shared/i18n/tr.ts)), en toutes lettres (valeurs en `{nom}`), et **ses trois traductions** vont dans `src/shared/i18n/en.json`, `de.json` et `es.json` ; un texte écrit dans `index.html` n’a besoin que de ces traductions. `tools/i18n/complete.test.ts` échoue sinon : il refuse aussi tout nouveau texte français écrit hors de `tr`. Une chaîne que le cycliste ne lit jamais (journal, nom de lieu, erreur interne) et qu'il signale quand même s'ajoute à `tools/i18n/french-kept.json`. Une page de `public/` existe dans les quatre langues (`tools/i18n/pages.test.ts`). Dates, heures et nombres : `locale()` et `decimalMark()`, jamais `'fr-FR'`.

## Design : itérer avant de montrer

Pour tout travail d’apparence (modèles 3D, écrans, icônes, illustrations), suivre le skill [`design-iteratif`](.claude/skills/design-iteratif/SKILL.md) : captures de près sous plusieurs angles, comparaison à la référence, corrections répétées jusqu’à un résultat satisfaisant, puis seulement le montrer. Les [standards de qualité](.claude/skills/design-iteratif/standards.md) s’appliquent à chaque fois, et **chaque retour de Tom sur l’apparence s’y ajoute dans le même changement, sans qu’il le demande**.

## Tests : chaque fonctionnalité, sur les cinq appareils

**Toute fonctionnalité, nouvelle ou ancienne, doit avoir une couverture de test complète sur cinq profils.** Un changement n'est pas terminé tant que ses scénarios ne passent pas sur les cinq (ou que l'écart n'est pas dit et expliqué dans le compte rendu).

| Profil (`--profile`) | Moteur | Taille |
|---|---|---|
| `desktop` | Chromium | 1280 × 800, souris |
| `mac` | Chromium (Chrome, Edge) sous macOS | 1280 × 800, souris |
| `pixel9` | Chromium Android | 915 × 412 paysage, plein écran, tactile |
| `iphone13` | WebKit iOS | 844 × 390 paysage, plein écran, tactile |
| `ipad` | WebKit iPadOS | 1194 × 834 paysage, plein écran, tactile |

- Les scénarios de bout en bout sont dans `tools/e2e/` ([README](tools/e2e/README.md)) : `npm run e2e -- <scénario> --profile <profil>` ou `--profile all`. **Un scénario ne fixe jamais lui-même l'appareil** : il ouvre sa page par `openPage` / `newContext` de `tools/e2e/lib.cjs`, qui appliquent le profil demandé. Sans `--profile`, le comportement par défaut d'avant reste.
- **Les e2e se jouent toujours sur la CI, jamais en local** (les cinq appareils y tournent en parallèle). La CI part seule sur une pull request ; sur `main`, les e2e complets tournent la nuit (ou « Run workflow »). **Dès qu'un changement est prêt et poussé, ouvrir directement la pull request, sans demander** ; ne pas lancer avant à la main `e2e.yml` sur la branche, car GitHub rejoue les vérifications de zéro à l'ouverture de la PR. Les commandes `npm run e2e` ci-dessus restent celles que la CI joue. **En local, avant de pousser : `tsc` et le lint seulement.** Aucun test en local, ni unitaire ni e2e : la CI les joue tous (consigne de Tom). Les tests s'écrivent toujours avec le code.
- **Une pull request qui échoue en CI se corrige tout de suite, sans demander** (consigne de Tom) : lire le journal, corriger, pousser, **dès le premier contrôle rouge, sans attendre la fin des autres tests**. Relever un budget reste sa décision.
- **Nouveau code** : écris ou étends le scénario dans le même changement, puis fais-le jouer par la CI sur les cinq profils. **Ancien code que tu touches** : s'il n'a pas de scénario sur les cinq profils, comble-le dans le même changement.
- **Mac : seuls Chrome, Edge et les autres Chromium sont pris en charge.** Safari n'a pas de Bluetooth web : l'application y affiche un écran qui renvoie vers Chrome ou Edge, sans rien tester d'autre.
- WebKit de Playwright est le moteur de Safari, pas Safari : il reproduit le focus des boutons, les événements et la mise en page, mais pas les réglages du système, la barre d'adresse ni le plein écran réel. Ce qu'il ne couvre pas se vérifie sur l'appareil : dis-le.
- Dans le compte rendu : « vérifié sur desktop, mac, pixel9, iphone13, ipad », ou la liste de ceux qui manquent et pourquoi. Installation : `npx playwright install chromium webkit`.

## Pull requests : toujours les ouvrir

**Dès que le travail est poussé, ouvre la pull request vers `main` sans attendre qu'on te la demande** (demande de Tom, plus simple à suivre), avec le modèle `.github/pull_request_template.md`. Si la PR de la branche est déjà ouverte, le nouveau push la met à jour : pas de seconde PR. La fusion reste à Tom. Quand un contrôle de la PR échoue, pousse le correctif dès que la cause est trouvée, sans attendre la fin du reste de la CI.

## iPhone : toujours sans bordures

Sur iPhone, l'application s'affiche **sans bordures, en plein écran**, y compris dans le navigateur : pas de barres Safari autour de la page. Pour tout test, audit, capture ou calcul de mise en page sur iPhone, utiliser la **taille plein écran** de l'appareil, jamais la fenêtre réduite de Safari :

| Appareil | Paysage | Portrait |
|---|---|---|
| iPhone 13 | 844 × 390 | 390 × 844 |

Avec Playwright : `{ ...devices['iPhone 13 landscape'], viewport: { width: 844, height: 390 }, screen: { width: 844, height: 390 } }` (voir `tools/audit/screens.cjs`). Pas de 750 × 342 (fenêtre Safari) : ce format est hors périmètre.
