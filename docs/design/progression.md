# Progression : points, niveaux, faits marquants

Référence du calcul, deuxième morceau du lot 1 ([motivation.md](motivation.md)), après le [carnet](carnet.md). Écrit le 4 décembre 2026. **Aucun écran n'est encore codé** : les [maquettes](https://claude.ai/artifact/EBbtHbAkzHn9HzWS4AQZE4) (fin de sortie, accueil, écran Progression) attendent leurs choix.

## Décisions

| Date | Décision |
|---|---|
| 2026-12-03 | Barème et courbe des niveaux validés. |
| 2026-12-04 | Maquettes : le crème est gardé, avec un ocre clair et brillant. |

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

Pas encore comptés : l'objectif de la semaine (lot 3), les défis (lot 2), les records de route (lot 4).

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

Dans `domain/progress/`, pur et testé :

| Fichier | Rôle |
|---|---|
| `score.ts` | le barème : ce que chaque sortie rapporte, les totaux, les records |
| `level.ts` | la courbe des niveaux |
| `highlights.ts` | les faits marquants d'une sortie |
| `course-loops.ts` | les boucles des parcours, et si une sortie en a bouclé une |
