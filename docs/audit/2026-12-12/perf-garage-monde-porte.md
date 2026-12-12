# Le garage saccade depuis que le monde vit derrière la porte (12 décembre 2026)

Base : `main` à `869b846`. Machine : Intel UHD 630, Chrome sans fenêtre, WebGPU, 1920 × 960, densité 1, images cadencées comme à l'écran. La vraie page d'accueil, porte levée sur le Col des Érables (`tools/perf/garage-page.cjs`).

## Cause

Le garage et le monde sont deux scènes 3D, chacune sur son canevas. Depuis le monde en direct derrière la porte (PR #161, 10/12), la route est dessinée en continu sous le garage :

- **en plein écran**, alors que l'ouverture de la porte n'en montre qu'environ un sixième (`RideView.drawDeparture`) ;
- **30 fois par seconde au repos** (`app/rest-cadence.ts`). Le ralentissement prévu pour un appareil qui peine demande six écarts de plus de 50 ms **d'affilée** ; ici les écarts alternent entre 17, 33 et 67 ms, il ne se déclenche presque jamais ;
- **à chaque image du garage** dès qu'il s'anime, en plus de cette cadence (`composition/door-world.ts`, `frameHooks`), alors que la caméra du garage ne bouge pas pendant une marche.

Une image du monde coûte une trentaine de millisecondes sur cette puce (déduit des cadences ci-dessous) : à 30 par seconde, elle la remplit à elle seule.

## Mesures

| | Au repos, rien touché | Pendant une marche |
|---|---|---|
| `main` (quatre tours) | 45 à 48 i/s, puce à 93–97 %, 95e centile 50 à 67 ms | **18 à 23 i/s** |
| Porte au décor peint (aucun monde) | 59 i/s, 50 % | 55 i/s |
| Monde animé mais plus redessiné | 59 i/s, 22 % | 57 i/s |
| Monde dessiné dans le seul rectangle de la porte | 50 i/s, 77 % | 29 i/s |
| Monde à demi-définition | 51 i/s, 81 % | 28 i/s |
| Pendant une marche, monde laissé à sa cadence | — | 28 i/s |
| Rectangle **et** cadence | 57 i/s, 71 % | 42 i/s |
| Carte NVIDIA T1000, `main` | 60 i/s, 25 % | 54 i/s, 39 % |

- Le coût est celui du dessin, pas de l'animation (monde non redessiné : tout revient).
- Il n'est pas que de pixels : à demi-définition, il reste lourd (géométrie et ombres, environ 320 appels par image).
- Le rectangle rend la même image à l'écran (rectangle relevé à la main pour cette taille ; un correctif devra le calculer depuis la caméra, et le suivre au départ quand elle bouge).
- Le pourcentage d'occupation dépend de la fréquence que prend la puce : comparer les images par seconde d'abord.

## Autre chose vu au passage

- La porte se lève 14 à 19 s après l'apparition du garage (38 s une fois, machine chargée).
- Les 10 premières secondes ont des images figées jusqu'à 0,4 s, **avec ou sans** le monde : c'est le garage qui finit de se préparer.
- De 10 à 20 s, avec le monde seulement : quelques images de 0,17 à 0,2 s quand la porte s'ouvre et que les programmes restants se préparent.

## Pourquoi on ne l'a pas vu

`garage-bench` ne dessine pas le monde derrière la porte, et les mesures du 9/12 précèdent son arrivée. La mesure de conception (8/12) portait sur le départ, sur Pixel 9.

## Correctif

Tant que la caméra du garage est immobile (repos, marches, porte qui bouge, début du départ) :

- la route ne se calcule que dans l'ouverture de la porte (`garage-opening.ts`, découpe `setScissor`) ;
- elle garde sa propre cadence au lieu de suivre chaque image du garage : **10 par seconde au repos**, 30 pendant un départ.

Dès que la caméra avance (la fin du départ), rien ne change : plein écran, image par image. Sans boucle de repos (rendu logiciel, mouvements réduits), chaque image du garage redessine encore la route.

| Avant → après, mêmes conditions, en alternance | Avant | Après |
|---|---|---|
| Au repos | 44 à 53 i/s, puce à 87–97 % | 59 i/s, 26 à 46 % |
| Marche | 17 à 23 i/s | 52 à 53 i/s |
| Départ | 19 i/s, pire image 117 ms | 31 i/s, pire image 84 ms (un tour à 183) |

La condition de ralentissement de la cadence (six écarts d'affilée) n'a pas été revue : à 10 images par seconde dans l'ouverture, elle ne sert plus qu'aux appareils très lents.

## Images vérifiées

Serveur de développement, garage au repos puis départ avec un trainer simulé, sur les cinq formats et en WebGL2 : la route remplit l'ouverture, amis compris, sans bande au bord ; la Sortie n'est jamais découpée. Sur WebKit (iPhone, iPad), ce PC rend trop lentement pour montrer l'avancée de la caméra au départ, avant comme après.

## Non mesuré

Pixel 9, iPhone et iPad réels (images par seconde et aspect), Safari, autres parcours que le Col, densité d'écran supérieure à 1.
