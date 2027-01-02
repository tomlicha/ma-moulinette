# Défis cachés et vestiaire

Référence du lot 2 de la progression ([motivation.md](motivation.md) ; points : [progression.md](progression.md)). Ouverte le 4 décembre 2026. Codés à ce jour : le calcul des défis, le vestiaire, ses écrans, le bandeau pendant la sortie et la découverte à la fin. [Maquettes](https://claude.ai/artifact/3M38GJetbkAFyNQDFq3xgp).

## Découpage

| Morceau | Contenu | État |
|---|---|---|
| 1 | Calcul des défis, catalogue des pièces, règles du vestiaire | fait |
| 2 | Écrans (vestiaire, défis, découverte en fin de sortie), points des défis, tenue sur le coureur et son portrait, choix gardés avec le compte | fait |
| 2 bis | Bandeau pendant la sortie quand un défi tombe | fait |
| 3 | Tenue vue par les autres, à vélo et à pied, avec l'activité en cours ([spec](../superpowers/specs/2026-12-23-tenue-vue-par-les-autres-design.md)) | fait |
| 4 | Les défis qui demandent une mesure de plus | à faire |

## Décisions

| Date | Décision |
|---|---|
| 2026-12-04 | Vestiaire **A · l'atelier** ; défis **C · le mur**. |
| 2026-12-04 | Un **bandeau de notification pendant la sortie** quand un défi tombe, en plus de l'écran de fin. |
| 2026-12-04 | Bandeau **A · sous la puissance** : une pastille d'une ligne. |

## Écrans

- **Progression** : « Vestiaire » (avec le nombre de pièces à choisir) et « Défis » en tête d'écran.
- **Le vestiaire se fait au garage** depuis le 15 décembre 2026 ([accueil-garage.md](accueil-garage.md), [spec](../superpowers/specs/2026-12-15-vestiaire-garage-design.md)) : la penderie, « Vestiaire » de la Progression et « Ta tenue » des Défis y mènent quand le garage est là ; on y **essaie** une pièce offerte avant de la prendre. Sans lui (ancien menu, scène indisponible), « Ta tenue » ouvre le même panneau sur un écran à part (2 janvier 2027).
- **Ta tenue** : un seul menu, le panneau du garage ([accueil-garage.md](accueil-garage.md)). Sans le garage, il est à droite et le coureur en 3D à gauche, qu'on tourne aux flèches ou en glissant. L'écran « atelier » (A, emplacements à gauche) est abandonné.
- **Défis** (C) : les 22 cases sur un écran. Une case cachée montre « ? » et son énigme, la barre d'un cumul à partir de la mi-chemin ; une case réussie son nom, sa date et sa pièce. Sur une fenêtre basse (téléphone couché), les cases ne gardent que « ? » et la touchée se lit à droite.
- **Découverte** : par-dessus le récapitulatif, un défi après l'autre ; « Le porter » ou « Voir ma sortie ». La maquette montrait le coureur : une grande pastille le remplace, pour ne pas monter un second moteur 3D au moment du récapitulatif.
- **Bandeau en route** (A) : pastille dorée sous le bloc central, « Défi découvert », le nom et les points, 6 s, sans rien à toucher ; plusieurs défis passent un à un. Place et empilement : [hud.md](hud.md). Il part à l'écriture de la sortie au carnet (toutes les 30 s, et à la fin d'une séance) : jusqu'à **30 s après** le moment exact. π, jugé sur la sortie arrêtée, n'a que l'écran de fin ; un défi réussi dans les dernières secondes aussi.
- La tenue habille le coureur de la sortie et son portrait (accueil, Appareils). Elle suit le compte (réglage `wardrobe`) : les choix de deux appareils s'additionnent.
- **Les autres la voient** (24 décembre 2026), vélo de triathlon et ses options compris : sur la route, derrière la porte du garage et sur la carte (couleur du maillot). Le maillot ou le cadre non choisis gardent la couleur de la place dans la salle ; écussons et combinaisons, à ton nom, seulement sur les trois plus proches. La salle ne vérifie pas que les pièces sont gagnées.
- **Une tenue par sport** (11 décembre 2026, [spec](../superpowers/specs/2026-12-11-tenue-course-design.md)) : en mode « Course à pied » du garage, le personnage du garage, le coureur de la route, le portrait et le miroir prennent la tenue de course, gardée à part (`runOutfit`) de celle du vélo. Six emplacements (maillot, short, casquette, verres, chaussures, chaussettes) ; les pièces sont communes, le casque peint la casquette. Une pièce d'un emplacement que la course n'a pas (cadre, gants…) se porte dans la tenue du vélo. Une tenue de course vide laisse le coureur à ses couleurs d'origine.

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
- **Le vélo de triathlon** (23 décembre 2026) est la première pièce qui change une forme : emplacement « Modèle » (vélo de route ou de triathlon), proposé parmi les pièces d’origine. Il arrive sur les roues à rayons du vélo de route. Quatre options ne se montent que sur lui et se gagnent aux paliers de niveau : roue avant à bâtons, roue arrière pleine, bidon de prolongateurs, bidon de selle. En porter une monte le vélo de triathlon ; revenir au vélo de route les retire. Les autres cyclistes (multijoueur, amis) restent montrés sur le vélo de route.
- À chaque niveau à partir du 2, **une pièce au choix parmi trois** ; aux niveaux 5, 10, 15…, trois pièces plus rares (métal, mat, tricolore). Les deux qu'on laisse sont reproposées plus tard.
- Les niveaux atteints sans avoir choisi attendent : rien ne se perd.
- Chaque défi donne une pièce introuvable autrement.
- Une pièce choisie est portée aussitôt ; on peut toujours revenir à la tenue d'origine.
- **La boutique** (31 décembre 2026, [spec](../superpowers/specs/2026-12-31-boutique-design.md)) : des pièces qu'on achète avec des gouttes, après les pièces possédées de leur emplacement. Elles s'essaient avant l'achat, qui se fait en deux touchers. La Classique (vélo acier, emplacement « Modèle ») et les Carbone profondes (emplacement « Roues ») ; les roues ne vont pas avec le vélo de triathlon, le dernier mis l'emporte.

### Pièces provisoires

Les motifs et les objets modelés sont au lot 6. En attendant, ces récompenses sont des couleurs : maillot π (sans le symbole), cadre aux sept couleurs (deux couleurs), casque de Noël (à la place du bonnet), **verres arc-en-ciel à la place de la traînée de lumière**.
