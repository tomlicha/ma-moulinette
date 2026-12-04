# Défis cachés et vestiaire

Référence du lot 2 de la progression ([motivation.md](motivation.md) ; points : [progression.md](progression.md)). Ouverte le 4 décembre 2026. Codés à ce jour : le **calcul** des défis et les **règles** du vestiaire, sans écran et sans effet sur les points.

## Découpage

| Morceau | Contenu | État |
|---|---|---|
| 1 | Calcul des défis, catalogue des pièces, règles du vestiaire | fait |
| 2 | Écrans (Vestiaire, défis, découverte en fin de sortie), points des défis, tenue sur le coureur et son portrait, choix gardés avec le compte | maquettes à choisir |
| 3 | Tenue vue par les autres (nouvelle version du protocole) | à faire |
| 4 | Les défis qui demandent une mesure de plus | à faire |

## Défis

Comme les points, rien n'est gardé : un défi se **recalcule à partir du carnet**, sortie après sortie. Une sortie au trainer simulé ne compte pas. Les défis réussis avant leurs écrans apparaîtront avec eux.

Un défi est un fichier de [`domain/progress/challenges/catalog/`](../../src/domain/progress/challenges/catalog/), nommé d'après son id (qui ne change jamais).

### Première série (22)

Conditions et pièces : [motivation.md](motivation.md#défis-cachés). Précisions du calcul :

| Défi | Rareté | Règle précise |
|---|---|---|
| Mont Royal | 50 | cumul du dénivelé pédalé |
| Mont Blanc, Kilimandjaro | 150 | idem |
| Everest, Olympus Mons | 500 | idem |
| L'Enfer du Nord | 150 | 100 passages complets de la seconde moitié de la piste |
| Sans les câbles | 150 | la D 211 montée puis descendue, dans la même sortie |
| Liftier | 50 | 10 trajets de l'ascenseur céleste |
| Chasseur d'arc-en-ciel | 150 | 5 boucles entières du parcours |
| Tournée du mont Royal | 150 | 5 tours dans la même sortie, le premier pris où l'on veut |
| Tour du propriétaire | 150 | les sept parcours bouclés |
| La Moulinette | 150 | |
| Plein vent | 50 | 60 km/h atteints : le carnet ne sait pas si c'était en descente |
| π | 150 | |
| L'aube, Lutin, Réveillon | 50 | heure et jour du cycliste |
| Quatre saisons | 150 | décembre, janvier et février d'une même année civile font son hiver |
| Bissextile | 500 | |
| Sans faute | 150 | |
| Le retour | 50 | 21 jours ou plus entre deux sorties |
| Carré d'as | 500 | records des quatre durées dans le même mois, à partir de la 4ᵉ sortie |

La **rareté de chaque défi** (50, 150 ou 500 points) et les **énigmes** sont une proposition, à relire.

### Plus tard

| Défi | Ce qui manque au carnet |
|---|---|
| Métronome | la régularité de la puissance, ERG désengagé |
| Montée en puissance | la puissance au début et à la fin d'une montée |
| Porteur d'eau, Capitaine, Peloton, La chasse | ce qui se passe avec les autres coureurs |
| Parole tenue | les séances planifiées manquées |
| Sage comme une image | les zones tenues pendant une récupération |

Ils ne compteront qu'à partir du jour où leur champ entrera au carnet.

## Vestiaire

- **Couleurs et finitions** seulement dans ce lot : maillot, cuissard, casque, verres, chaussures, chaussettes, gants, cadre, guidoline, selle, pneus.
- À chaque niveau à partir du 2, **une pièce au choix parmi trois** ; aux niveaux 5, 10, 15…, trois pièces plus rares (métal, mat, tricolore). Les deux qu'on laisse sont reproposées plus tard.
- Les niveaux atteints sans avoir choisi attendent : rien ne se perd.
- Chaque défi donne une pièce introuvable autrement.
- Une pièce choisie est portée aussitôt ; on peut toujours revenir à la tenue d'origine.

### Pièces provisoires

Les motifs et les objets modelés sont au lot 6. En attendant, ces récompenses sont des couleurs : maillot π (sans le symbole), cadre aux sept couleurs (deux couleurs), casque de Noël (à la place du bonnet), **verres arc-en-ciel à la place de la traînée de lumière**.
