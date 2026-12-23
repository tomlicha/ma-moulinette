# Performances sur mobile (19 décembre 2026)

Mesures sur un **Pixel 9** réel (Chrome 159, WebGL2 : Chrome n'y donne pas WebGPU, 8 cœurs, densité d'écran 2,625), plus les relevés de fluidité des téléphones en usage. Rien n'a été changé au rendu à partir de ces mesures, hors le correctif de la porte vide (PR #226) : les axes restent à choisir.

## En bref

| Sujet | Constat |
|---|---|
| Sortie | environ 30 images par seconde tenues, stables sur 10 minutes |
| Limite en sortie | **le processeur**, pas la puce graphique |
| Depuis le 17 décembre | la sortie est 14 à 27 % plus rapide |
| Garage à l'écran | 2,3 s au premier chargement (3,1 s à 12 Mbit/s), 1,2 s au retour |
| Après le garage | **environ 47 s d'à-coups** (gels jusqu'à 1,9 s) avant que la porte s'ouvre, **à chaque visite** |
| Défaut trouvé | la porte s'ouvrait sur un aplat bleu (corrigé, PR #226) |

## La sortie

`main` `bf7015d`, serveur de développement par USB, plein écran 923 × 411, qualité basse (celle des écrans tactiles), décor de Noël et hiver actifs, comme chez les utilisateurs à cette date.

### Comme en sortie

Netteté automatique, HUD à aplats, départ à 1,5 km, 30 km/h, stockage vidé avant chaque essai.

| Parcours | Durée mesurée | Images affichées par seconde | 95ᵉ centile | 99ᵉ centile | Images de plus de 50 ms |
|---|---|---|---|---|---|
| Mont-Tremblant | 60 s | 28,3 | 33 ms | 67 ms | 52 |
| GP de Montréal | 60 s | 27,8 | 33 ms | 83 ms | 72 |
| Col des Érables | 60 s | 26,8 | 50 ms | 83 ms | 108 |
| La Rive | 60 s | 26,7 | 50 ms | 83 ms | 96 |
| Mont-Tremblant | 10 min | 28,8 | 33 ms | 50 ms | 215 |

Sur les 10 minutes, par tranches de 30 s : 23 et 26 images par seconde la première minute, puis 29 à 30 jusqu'au bout.

### Le processeur limite

Sans le plafond de 30 et à netteté fixe (1,5 pixel par point, canevas 1 384 × 616), les images par seconde valent exactement 1 000 divisé par le temps processeur d'une image (32,9 ms → 30,3 i/s). La puce graphique attend.

Conséquence : le régulateur de résolution agit sur ce qui ne limite pas. Pendant l'essai de 10 minutes il a changé 15 fois de netteté, entre 1 et 1,5 pixel par point, à cadence égale.

Pendant ce même essai, **les ombres ont été retirées** (`mm.shadows`, retenu 7 jours). L'hypothèse, non vérifiée : les premières images lentes (préparation encore en cours) au plancher de netteté ont déclenché la règle.

### Avant et après les changements récents

`e95a11a` (17/12) contre `bf7015d` (19/12), sans plafond, netteté fixe, `pret=1`, 30 s, trois tours en alternant l'ordre.

| Parcours | 17/12 (i/s) | 19/12 (i/s) | Écart | Processeur par image |
|---|---|---|---|---|
| Mont-Tremblant | 24,9 | 30,4 | +22 % | 39,6 → 32,8 ms |
| GP de Montréal | 24,3 | 30,8 | +27 % | 37,9 → 32,7 ms |
| Col des Érables | 24,4 | 27,9 | +14 % | 39,1 → 34,0 ms |

Entre les deux : Montréal en ville, le sol, l'hiver, les têtes et les bustes, et les correctifs de netteté, d'ombres et d'objets cachés du 18. Le gain vient sans doute des objets cachés (positions non recalculées), **non isolé**. Appels de dessin (250 à 265) et triangles (1,7 à 1,9 million) sont du même ordre des deux côtés.

### Où va le temps processeur

Profil de 12 s en roulant (échantillons du fil principal), Mont-Tremblant / Montréal.

| Poste | Part |
|---|---|
| Dessin (three.js, `renderWithSingleMatrixPass`) | 70 % / 64 % |
| dont préparation de chaque objet (`updateForRender`) | 37 % / 35 % |
| dont passe d'ombre | 12 % / 9 % |
| Mise à jour du monde | 13 % / 13 % |
| dont **fabrication du terrain en roulant** (`terrain.ts` : `gridMeshSteps`, avec `nearestRoad`, `groundColor`, `groundAlt`) | 10,5 % / 11,7 % |
| Ramasse-miettes | 2,5 % / 2,2 % |
| Au repos | 5 % / 11 % |

### Un gel par sortie

Aux quatre essais « comme en sortie », une image de 420 à 450 ms tombe environ 6 s avant la fin de la préparation des programmes (`ride:rest`), donc pendant `compileRest`. Mesuré sur le serveur de développement.

### Chauffe

31 °C de peau au départ, 39 à 40 °C après une dizaine d'essais enchaînés. Le cœur le plus rapide est alors plafonné à 1,75 GHz au lieu de 3,1 (et descend à 1,4), alors que le statut thermique d'Android n'indique que 0 puis 1. Sur les 10 minutes plafonnées à 30, il remonte et la cadence tient. Un essai à froid flatte donc le téléphone.

## Le garage

`main` `534ffce`, **version construite** servie en brotli par USB, onglet Chrome en paysage (857 × 331). « Premier » : adresse neuve, ni cache, ni stockage, ni service worker. « 12 Mbit/s » : débit et 40 ms de latence simulés pour la page.

| Depuis l'ouverture de la page | Premier, USB (3 essais) | Premier, 12 Mbit/s (3) | Retour, USB (2) | Retour, 12 Mbit/s (1) |
|---|---|---|---|---|
| Première apparition | 0,9 à 1,1 s | 0,7 à 1,1 s | 0,6 à 1,0 s | 1,2 s |
| **Garage à l'écran** | 2,2 à 2,5 s | 3,1 à 3,7 s | 1,2 s | 1,4 s |
| Blocages avant le garage (total) | 1,5 s | 1,5 s | 0,6 s | 0,7 s |
| Plus long blocage avant le garage | 0,3 s | 0,3 s | 0,3 s | 0,3 s |
| **Porte ouverte sur la route** | 47,6 à 48,4 s | 48,7 à 51,4 s | 46,5 à 46,7 s | 49,1 s |
| Préparation terminée | 56 s | 57 à 60 s | 55 à 56 s | 58 s |

Avant le garage : 1,3 à 1,6 Mio sur le réseau au premier chargement, presque rien au retour.

### Les 47 secondes après le garage

Le garage est affiché mais le monde de la sortie se construit derrière lui, sur le même fil. Entre le garage et l'ouverture de la porte : environ 70 images de plus de 100 ms, 95ᵉ centile à 83–100 ms, **gel le plus long 1,8 à 1,9 s**, une trentaine de tâches de plus de 200 ms (15 s à elles seules). Le cache n'y change rien : c'est du calcul, pas du téléchargement.

Détail d'un premier chargement, d'après les repères `ride:*` :

| Étape | De … à | Durée |
|---|---|---|
| Moteur et modèles | 2,5 → 2,7 s | en parallèle |
| Réseau des routes (`WorldLayout.build`) | 2,7 → 7,6 s | 5 s |
| Routes, villages et décor (`buildWorldSteps`) | 7,6 → 32,9 s | **25 s** |
| Abords du départ (`primeSteps`) | 32,9 → 41,7 s | 9 s |
| Compilation (`compileAsync`) | 41,7 → 48,0 s | 6 s |
| Reste du décor et des programmes (`compileRest`) | 48,4 → 56,5 s | 8 s, porte déjà ouverte |

Le travail est déjà découpé en étapes rendues à la page (`background.run`), mais certaines étapes durent plus d'une seconde.

### L'usage du garage, une fois tout prêt

Plein écran, deux passages.

| Geste | Constat |
|---|---|
| Au repos | 11 à 15 images dessinées par seconde, aucun gel (pire 50 ms) |
| Penderie | 57 à 60 images par seconde, un accroc de 100 à 180 ms à l'ouverture |
| Vitrine, vélo, tableau | zoom sans gel au-delà de 100 ms ; plus rien n'est redessiné une fois la caméra posée |
| Départ (« Rouler », trainer simulé) | 8 s, 33 images par seconde, 95ᵉ centile 50 ms, pire 133 à 167 ms |
| Les 8 premières secondes de la sortie | 28 à 30 images par seconde, 95ᵉ centile 67 ms, pire 183 à 200 ms |

### La porte vide

À l'ouverture de la porte, la route n'est dessinée qu'une fois (depuis le 17/12). La section Sortie s'affiche alors et son canevas passe de 857 à 858 px (`window.innerWidth` contre `clientWidth`, densité fractionnaire) : il est effacé, et la porte reste sur un aplat bleu. Reproduit à chacun des 9 chargements. Corrigé par la PR #226, vérifié sur le Pixel 9.

## Les téléphones en usage

Relevés `ride_perf` du 16 au 19 décembre, en lecture seule.

| Puce graphique | Temps roulé | Parcours | Constat |
|---|---|---|---|
| Samsung Xclipse 940 (832 × 384) | 64 min | La Rive | 60 images par seconde une vingtaine de minutes, puis 30 réguliers (95ᵉ centile 33,5 ms) ; netteté 1 à 1,5 ; ombres gardées |
| Mali-G715, celle des Pixel 8 et 9 (980 × 443), deux relevés | 4 min | Mont-Tremblant (19/12) | médiane 33 ms, 95ᵉ centile 50 à 67 ms, 27 à 47 % du temps sous 25 images par seconde, ombres retirées, une image de 3,7 s |

Aucun relevé d'iPhone ni d'iPad sur la période.

## Axes proposés, par gain attendu

1. **La préparation du monde derrière le garage** : 47 s d'à-coups à chaque visite. Découper plus fin, déplacer le calcul hors du fil principal (réseau et terrain), ou le garder d'une visite à l'autre.
2. **Ne plus baisser la netteté quand le processeur limite**, et ne pas compter les images de la préparation pour le retrait des ombres.
3. **Alléger la fabrication du terrain en roulant** (11 % du processeur).
4. **Supprimer le gel de 0,4 s** pendant `compileRest`.
5. **Réduire les appels de dessin** (environ 250) : le plus gros poste, le plus long chantier.

## Ce que ces mesures ne disent pas

- Un seul téléphone mesuré au banc ; **iPhone et iPad non mesurés**.
- La sortie est mesurée sur le serveur de développement, pas sur la version construite ; son temps de lancement n'y veut rien dire.
- Le garage est mesuré dans un onglet, pas en application installée plein écran au chargement ; le réseau simulé ne bride pas le service worker ; le cache de programmes graphiques du téléphone n'était sans doute pas vide.
- Téléphone posé et en charge : ni trainer Bluetooth, ni vraie sortie longue.
- Les PC (portables à 4 cœurs, les plus lents des relevés) restent à mesurer au banc.

## Refaire ces mesures

Les scripts de pilotage étaient jetables et ne sont pas dans le dépôt. La méthode et ses pièges :

- `adb reverse` pour chaque port servi, `adb forward tcp:9333 localabstract:chrome_devtools_remote`, puis protocole DevTools. Serveur de développement : `vite --host 127.0.0.1` (sinon IPv6 seul).
- Le port de débogage de Chrome n'est pas ouvert tout de suite après `am start` : réessayer.
- Plein écran : `requestFullscreen` par `Runtime.evaluate` avec `userGesture`. **Ne pas attendre** `screen.orientation.lock` ni `wakeLock` : la promesse peut ne jamais répondre.
- Écran allumé : `adb shell svc power stayon true`, à remettre à `false` ; en onglet, `settings put system user_rotation 1`, à remettre à `0`.
- `viewport-fit=cover` sur la page du banc, sinon une bande noire retire 7 % des pixels.
- Vider le stockage entre deux essais (`mm.resolution2`, `mm.shadows`), et noter à chaque essai la température (`dumpsys thermalservice`) et `scaling_max_freq`. Alterner les variantes plutôt qu'attendre le refroidissement.
- Premier chargement : une **adresse neuve** (autre port) plutôt que vider le cache de Chrome ; effacer ensuite ces adresses (`Storage.clearDataForOrigin`).
- Vérifier sur une **photo du vrai écran** (`adb exec-out screencap`) : les chiffres ne disaient rien de la porte vide.
