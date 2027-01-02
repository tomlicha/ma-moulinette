# Ma Moulinette en anglais, allemand et espagnol

## Intention

Tom veut « le support complet de l'application en anglais, allemand et espagnol ». Lecture retenue (la mienne, à corriger) :
toucher des cyclistes hors francophonie, à l'heure où l'application entre sur des annuaires en anglais.

## Buts

- Tout ce que voit un nouveau cycliste est en anglais, allemand ou espagnol : écrans, messages (serveur compris), dates et
  nombres, séances et objets fournis, guides, pages légales, demandes d'autorisation de l'application iPad / iPhone.
- Google indexe chaque langue à sa propre adresse.
- Le français ne change pas : mêmes textes, même adresse, rien de plus à télécharger.

## Non-buts

- Traduire les nouveautés déjà publiées (choix de Tom) : hors français, le journal commence avec le support de la langue.
- Les miles, les livres et les pieds : on reste en km, kg et mètres.
- Traduire les vrais noms de lieux (Alpe d’Huez, Montréal, Mont-Tremblant et leurs routes) et ce que les cyclistes
  écrivent (pseudos, noms de groupes et de leurs séances). Les routes, parcours et segments inventés sont traduits
  (choix de Tom) : « Col des Érables » devient « Maple Pass ».
- Les textes de la fiche App Store, les journaux techniques et la documentation du dépôt.
- D'autres langues. Le mécanisme ne doit pas les empêcher.

## Contraintes

- Environ 14 500 mots dans le code (environ 1 800 chaînes), 8 000 dans les nouveautés (hors périmètre pour l'existant),
  4 800 dans les pages. Comptage automatique, approximatif.
- Budget du JS au lancement : 163,8 Kio sur 170.
- D'autres sessions modifient les mêmes écrans : avancer par petits lots.
- Les traductions sont faites par Claude, sans relecture par un locuteur natif.

## Approches

| Approche | Pour | Contre |
|---|---|---|
| **A. Le texte français sert de clé** : `tr('Brancher')`, un dictionnaire par autre langue (retenue) | Le code reste lisible ; le français ne télécharge rien ; les tests e2e actuels restent valables ; petits diffs | Retoucher une phrase française oblige à la retraduire (un test le rappelle) |
| B. Des clés nommées (`accueil.brancher`) et quatre dictionnaires | Plus classique, plus propre à long terme | Déplace 1 800 chaînes hors du code ; gros diffs, conflits avec les autres sessions |
| C. Une bibliothèque (i18next ou autre) | Pluriels et formats prêts à l'emploi | Pèse sur un budget presque plein, pour ce que `Intl` fait déjà |

## Comment ça se comporte

### La langue suit l'adresse

`/` est en français, `/en/`, `/de/` et `/es/` dans leur langue : mêmes écrans, textes fixes, titre et description traduits au
moment du build, avec les balises `hreflang` et le sitemap.

**Ceci change le point 1 de ma première proposition** (« la langue suit l'appareil ») : le robot de Google se présente avec un
appareil en anglais. Si `/` suivait l'appareil, Google verrait le site en anglais et le référencement français serait perdu.
Donc :

- **Dans le navigateur**, sur `/`, un appareil réglé dans une des trois langues voit une proposition à un toucher (« Use in
  English? »). Rien ne bascule tout seul.
- **Application iPad / iPhone et application installée** : elles suivent la langue de l'appareil, faute de robot.
- **Réglages → Langue** : le choix est gardé sur l'appareil ; l'application va ensuite à l'adresse de cette langue.

Le choix ne suit pas le compte (à ajouter plus tard si on le demande).

### Le mécanisme

- `tr('…', { n })` et une forme plurielle (`Intl.PluralRules`), dans `src/shared/` pour que le domaine s'en serve.
- Le dictionnaire de la langue se charge avant l'application.
- Les 14 formats de date et de nombre forcés en `fr-FR` / `fr-CA` passent par une seule fonction.
- Le serveur répond dans la langue que le client annonce.
- Un test liste tous les textes à traduire (appels `tr`, textes des pages) et échoue s'il en manque un dans une langue.

### Guides, pages légales, nouveautés

- Guides et pages légales traduits sous `/en/`, `/de/`, `/es/`, avec des adresses dans la langue. Les pages légales traduites
  disent que la version française fait foi.
- Une entrée de nouveauté ajoutée après la sortie d'une langue porte son titre et son texte dans chacune ; le test le vérifie.
  Les anciennes ne s'affichent qu'en français.

## Lots

Aucune langue n'est proposée tant qu'elle n'est pas complète : on ne montre jamais un écran à moitié traduit.

1. **Mécanique** : `tr`, chargement, formats, build de `/en/`, test de complétude. Rien de visible.
2. **Anglais, écran par écran** (plusieurs PR) : le français ne bouge pas.
3. **Sortie de l'anglais** : `/en/`, proposition, réglage, guides et pages légales (la page Confidentialité et ses
   traductions disent le cookie de langue `mm_lang`), nouveautés.
4. **Allemand et espagnol** : traductions, pages, sortie.

## Vérification

- Les scénarios actuels tournent en `fr-CA` (la langue du navigateur de test est fixée).
- Un scénario `langues` sur les cinq appareils parcourt les écrans principaux dans chaque langue : pas de texte français
  restant, rien de coupé ni qui déborde (l'allemand est plus long que le français).

## Ce que ça coûte ensuite

Chaque nouvelle fonction devra écrire ses textes en quatre langues, sinon la CI échoue. La règle ira dans `CLAUDE.md`. Les PR
ouvertes au moment du lot 2 devront traduire leurs nouveaux textes.

## Laissé à la mise en œuvre

Format des dictionnaires, façon d'attendre leur chargement, découpage des écrans du lot 2, poids réel au lancement hors
français (à mesurer au lot 1 ; relever un budget reste la décision de Tom).
