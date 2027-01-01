# Progression : points, niveaux, faits marquants

Référence du calcul et des écrans, deuxième morceau du lot 1 ([motivation.md](motivation.md)), après le [carnet](carnet.md). Écrit le 4 décembre 2026. [Maquettes](https://claude.ai/artifact/EBbtHbAkzHn9HzWS4AQZE4).

## Décisions

| Date | Décision |
|---|---|
| 2026-12-03 | Barème et courbe des niveaux validés. |
| 2026-12-04 | Maquettes : le crème est gardé, avec un ocre clair et brillant. |
| 2026-12-04 | Écran Progression refait : **la montée** (maquettes [version 3](https://claude.ai/artifact/7QwsbZqi3aQ38U1PNGpDud), page « A · version 3 »). Décor dessiné à plat, coureur compris, dans sa tenue. |
| 2026-12-04 | Fin de sortie : **A** sur grand écran (colonne à droite), **D** sur téléphone (bandeau). Accueil : **E** (anneau autour du coureur). Écran Progression tel que maquetté. |

## Écrans

### Accueil (E)

La pastille du coureur porte un **anneau** autour du portrait : la part parcourue du niveau. Elle **ouvre la progression** ; « Ta fiche », en haut de la progression, la ferme et ouvre la fiche du coureur au garage (on peut aussi toucher le personnage) ; en ancien menu ou sans scène, c'est la fenêtre « Mon coureur ».

| Taille | La pastille montre |
|---|---|
| Plus de 1 260 px, compte connecté (ou serveur sans compte) | « Niveau 4 · 230 W · 78 kg », et dessous ce qui manque jusqu'au niveau suivant |
| Plus étroit, ou visiteur sans compte | « Niveau 4 », et dessous la FTP et la masse : la pastille ne prend pas plus de place qu'avant, le bouton Strava et sa phrase gardant la leur |
| Téléphone couché | le portrait, l'anneau et le numéro du niveau en jeton |

### Progression : la montée

Boîte de dialogue plein écran, **sans défilement** : un paysage, et ce qu'il dit.

| Dans le paysage | Sens |
|---|---|
| Très grand numéro, barre graduée, étapes | le niveau, ce qui manque, l'étape du décor |
| Coureur et traînée dorée | la part du niveau déjà faite ; il porte sa tenue |
| Carte devant lui | les trois pièces du niveau qui vient ; **quand un niveau attend son choix**, la carte devient « À toi de choisir » et on prend la pièce là |
| Bornes | niveau atteint, suivant, intermédiaires, sommet |
| Panneau « Sommet » | le prochain niveau à pièce rare après le suivant |
| Montgolfière « ? » | l'énigme d'un défi caché (un cumul à mi-chemin d'abord) ; cachée quand tout est réussi |
| Barre du bas | semaine, dernière sortie, record de 20 minutes, barème : chacun ouvre son panneau |

Décor par étape : **la plaine** (niveaux 1 à 9), **les cols** (10 à 29), **au-dessus des nuages** (30 et plus, route arc-en-ciel). Il ne suit pas le thème clair ou sombre.

Petit écran (moins de 1 000 px de large ou 760 de haut) : mêmes éléments, plus petits ; les panneaux prennent tout l'écran. « Vestiaire », « Défis » et « Ta fiche » sont en tête. L'écran se ferme par la flèche, par Échap (qui ferme d'abord un panneau ouvert), ou quand l'écran change (départ au pédalage).

### Pendant la sortie

À vélo, le bloc central du HUD porte la barre du niveau ([hud.md](hud.md)), et un niveau passé s'y fête aussitôt. La sortie en cours est lue **en mémoire toutes les 5 s** (`app/level-watch.ts`, `domain/progress/live-level.ts`) : le carnet n'est ni écrit ni envoyé plus souvent. Un défi jugé à l'arrivée n'ajoute rien en route ; des sorties reçues du compte font monter la barre sans fête. Une sortie au trainer simulé ou en course à pied ne bouge pas la barre.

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

## Gouttes

La monnaie de la [boutique du vestiaire](../superpowers/specs/2026-12-31-boutique-design.md), recalculée du carnet comme les points (`domain/progress/credits/`) ; seuls les achats sont gardés, avec le prix payé, dans le vestiaire. Trainer simulé et course à pied : rien.

| Ce qui rapporte | Gouttes |
|---|---|
| Pédaler | 1 par minute, 180 au plus par jour (arrondi sur le cumul du jour) |
| Parcours bouclé | 100 la première fois, puis 20, une fois par jour et par parcours |
| Record sur un segment | 30, trois au plus par sortie ; le premier passage ne paie pas |
| Défi réussi | 50, 150 ou 500, comme les points |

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
| `live-level.ts` | le niveau pendant une sortie, et ceux qu'elle a fait passer |
| `climb.ts` | ce que la montée place le long de la route : étapes, sommet, défi de la montgolfière |
| `highlights.ts` | les faits marquants d'une sortie |
| `course-loops.ts` | les boucles des parcours, et si une sortie en a bouclé une |

Les écrans sont dans `ui/progress/` (pastille, montée — `climb-layout.ts` place, `climb-scene.ts` dessine —, colonne du récapitulatif, mots testés), branchés par `composition/progress.ts` et **chargés à part** (`progress-kit.ts`) : le budget du lancement ne les paie pas. Scénarios de bout en bout : `progress`, `levelup` (la barre et la fête).
