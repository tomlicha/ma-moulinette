# Progression : points, niveaux, faits marquants

Référence du calcul et des écrans, deuxième morceau du lot 1 ([motivation.md](motivation.md)), après le [carnet](carnet.md). Écrit le 4 décembre 2026. [Maquettes](https://claude.ai/artifact/EBbtHbAkzHn9HzWS4AQZE4).

## Décisions

| Date | Décision |
|---|---|
| 2026-12-03 | Barème et courbe des niveaux validés. |
| 2026-12-04 | Maquettes : le crème est gardé, avec un ocre clair et brillant. |
| 2026-12-04 | Fin de sortie : **A** sur grand écran (colonne à droite), **D** sur téléphone (bandeau). Accueil : **E** (anneau autour du coureur). Écran Progression tel que maquetté. |

## Écrans

### Accueil (E)

La pastille du coureur porte un **anneau** autour du portrait : la part parcourue du niveau. Elle **ouvre la progression** ; la fiche du coureur (masse, FTP, zones) s'ouvre par « Ma fiche » en haut de la progression.

| Taille | La pastille montre |
|---|---|
| Plus de 1 260 px, compte connecté (ou serveur sans compte) | « Niveau 4 · 230 W · 78 kg », et dessous ce qui manque jusqu'au niveau suivant |
| Plus étroit, ou visiteur sans compte | « Niveau 4 », et dessous la FTP et la masse : la pastille ne prend pas plus de place qu'avant, le bouton Strava et sa phrase gardant la leur |
| Téléphone couché | le portrait, l'anneau et le numéro du niveau en jeton |

### Progression

Boîte de dialogue plein écran, **sans défilement** : le niveau (anneau, total, ce qui manque, points de la semaine, distance au carnet), les six dernières sorties et leurs points (cinq sur un écran bas), les records de puissance sur 90 jours et depuis toujours, le barème. Sous 700 px de haut, le barème **prend la place des records** à la demande (« Comment gagner des points » / « Voir mes records »). Elle se ferme par « Accueil », par Échap, ou quand l'écran change (départ au pédalage).

### Fin de sortie (A et D)

Les points arrivent un instant après le [récapitulatif](recap.md), le temps que le carnet écrive la sortie.

- **1 100 px et plus (A)** : une colonne à droite de la carte, avec le niveau, les points gagnés (et « Nouveau niveau ! »), une ligne par raison, trois faits marquants au plus.
- **Plus étroit (D)** : un bandeau au-dessus des boutons, avec les points, la barre du niveau et le premier fait. « Détail » montre tout le reste par-dessus le récapitulatif, « Fermer » le replie.

Une sortie qui ne compte pas (moins de 30 s, trainer simulé) et la course à pied n'ajoutent rien : le récapitulatif reste celui d'avant. Une sortie arrêtée puis reprise additionne ses morceaux.

## Principe

Les points ne sont gardés nulle part : ils se **recalculent à partir du carnet**, sortie après sortie, dans l'ordre des départs. Un appareil et le serveur qui ont le même carnet trouvent le même total. Une sortie au trainer simulé ne compte pour rien, ni en points, ni en records, ni dans le rang des sorties.

## Barème

| Ce qui rapporte | Points | Règle précise |
|---|---|---|
| Effort | une heure à la FTP = 100 | Plein tarif jusqu'à 150 par jour, au quart au-delà. L'arrondi porte sur le cumul du jour. |
| Séance faite le jour prévu | +40 | Menée au bout. Une fois par jour et par séance, même relancée. |
| Tous les blocs tenus | +20 | Séance menée au bout. Une fois par jour. |
| Record personnel | +25 | Puissance sur 5 s, 1, 5 ou 20 min qui dépasse toutes les sorties d'avant. À partir de la 4ᵉ sortie, trois au plus, les efforts longs d'abord. |
| Parcours bouclé la première fois | +50 | Toutes ses routes d'affilée et dans le bon sens, quel que soit le parcours choisi au départ, même pris en route. |
| Dix minutes à plusieurs | +30 | Groupe ou suivi, cumulés sur le jour ; une fois par jour. |

Les [défis](defis.md) ajoutent leurs points à la sortie qui les réussit. Pas encore comptés : l'objectif de la semaine (lot 3), les records de route (lot 4).

## Niveaux

Passer du niveau *n* au suivant coûte `100 + 30 × (n − 1)` points. Le niveau 1 commence à zéro.

## Faits marquants

Trois au plus, toujours au moins un, dans cet ordre :

1. records de puissance (deux au plus, à partir de la 4ᵉ sortie) ;
2. parcours bouclé pour la première fois ;
3. meilleur effort des 90 derniers jours, quand le record plus ancien tient toujours ;
4. tous les blocs tenus ;
5. palier de distance au carnet (100, 250, 500, 1 000 km…) ;
6. plus longue sortie (à partir de la 4ᵉ) ;
7. rang de la sortie dans la semaine, qui commence le lundi ;
8. à défaut, la distance de la sortie et le total.

Aucun fait ne dévoile un défi caché.

## Limites

- Une sortie arrivée tard d'un autre appareil se range à sa date : un bonus de record peut alors passer à une autre sortie, ou disparaître si elle tombe avant la 4ᵉ.
- Un parcours bouclé se juge sur son tracé du moment. Avant de modifier les routes d'un parcours, il faudra garder dans l'entrée du carnet les parcours qu'elle a bouclés.

## Code

Le calcul est dans `domain/progress/`, pur et testé :

| Fichier | Rôle |
|---|---|
| `overview.ts` | ce que les écrans montrent : les gains d'un récapitulatif, la vue d'ensemble |
| `score.ts` | le barème : ce que chaque sortie rapporte, les totaux, les records |
| `level.ts` | la courbe des niveaux |
| `highlights.ts` | les faits marquants d'une sortie |
| `course-loops.ts` | les boucles des parcours, et si une sortie en a bouclé une |

Les écrans sont dans `ui/progress/` (pastille, écran, colonne du récapitulatif, mots testés), branchés par `composition/progress.ts` et **chargés à part** (`progress-kit.ts`) : le budget du lancement ne les paie pas. Scénario de bout en bout : `progress`.
