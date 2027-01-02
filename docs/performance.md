# Performances de la vue 3D

Fichier vivant : tout ce que les enquêtes ont appris sur la fluidité, pour en faire profiter les autres itinéraires. **À relire avant de toucher au rendu ou d'ajouter un parcours, à compléter après chaque enquête.** Les mesures détaillées et datées restent dans [docs/audit/](audit/README.md).

## État par itinéraire (4 décembre 2026)

Banc de la sortie, Intel UHD 630 (témoin de GPU modeste), Chrome sans fenêtre, WebGPU, qualité haute, 1920 × 960, images par seconde. Les mesures bougent de quelques images d'un passage à l'autre.

Deux corrections ce jour-là, chacune mesurée avant et après dans la même série : (1) l'ordre de dessin du relief lointain, (2) le matériau à roche réservé aux parois et aux pentes raides.

| Itinéraire | (1) à l'arrêt à 100 m | (1) 60 s en roulant | (2) à l'arrêt à 100 m | (2) 60 s en roulant |
|---|---|---|---|---|
| GP de Montréal | 17 → 38 | 15 → 28 | 32 → 42 | 26 → 33 |
| Mont-Tremblant | 21 → 23 | 17 → 19 | 21 → 43 | 19 → 37 |
| Alpe d'Huez | 21 → 22 | non mesuré | 21 → 50 | 20 → 33 |
| Col des Érables (témoin) | 49 → 50 | 38 → 40 | 50 → 49 | 39 → 39 |
| La Rive | 47 → 50 | non mesuré | non mesuré | non mesuré |

Correction 2, ailleurs sur les parcours (à l'arrêt) : Tremblant à 3 km 22 → 40, Montréal à 3 et 11 km 31 → 47 et 23 → 35, Alpe à 8 km 29 → 38, **Alpe à 3 km, au pied des grandes parois, 24 → 27 seulement**.

| 30 s en roulant, avant → après chaque correction | Montréal (1) | Montréal (2) | Tremblant (2) | Alpe (2) |
|---|---|---|---|---|
| WebGL2, 1920 × 960 | 16 → 29 | 29 → 36 | 20 → 39 | 21 → 36 |
| Profil des écrans tactiles (`quality=low`, 915 × 412, toujours sur l'Intel) | 46 → 66 | 63 → 77 | 48 → 75 | 55 → 81 |

Sur la carte NVIDIA T1000 du même ordinateur, correction 1 : Montréal 124 → 175.

Les chiffres « en roulant » ci-dessus ont été mesurés sans synchronisation verticale : un mode qui fabrique parfois des gels (voir les pièges) et abaisse alors la moyenne, avant comme après. Les mesures à l'arrêt n'en montraient pas.

### Gels en roulant

Images de plus de 100 ms sur 60 s de route, `VSYNC=1`, avant → après la préparation de tous les programmes (correction 3, [détail](audit/2026-12-04/perf-gels.md)). Les images par seconde ne changent pas.

| Cas | Images de plus de 100 ms | Compilations d'un bloc en route |
|---|---|---|
| GP de Montréal (un seul tour) | 4 → 0 | 9 → 0 |
| Mont-Tremblant, cinq tours alternés (total) | 62 (11,4 s) → 49 (8,1 s) ; d'un tour à l'autre, 4 à 23 avant, 3 à 16 après | 10 → 4 ou 5 |
| Alpe d'Huez, 90 s, trois tours | 12 · 11 · 11 → 9 · 4 · 10 | 2 → 0 |
| Alpe d'Huez, 60 s, trois tours | 0 · 0 · 2 → 1 · 4 · 3 | 2 → 0 |
| Col des Érables (témoin) | 0 → 0 | 0 → 0 |
| WebGL2 : Montréal · Tremblant | 7 · 5 → 6 · 2 | non compté |
| Profil des écrans tactiles, Montréal (sur l'Intel) | 1 → 0 | 8 → 0 |

## Le peloton (13 décembre 2026)

Banc de la sortie avec `riders=N`, Intel UHD 630, WebGPU, `VSYNC=1`, vraie fenêtre, 1280 × 900, HUD en verre dépoli, 27 km/h.

| Coureurs avec moi | Avant | Après |
|---|---|---|
| 0 | 44 images/s | 45 |
| 3 | 37 | 37 |
| 16 (le plus que la vue dessine) | **22** (6,6 M de triangles, 565 dessins) | **30** (3,1 M, 357) |

- Un cycliste complet pèse 100 000 triangles, dessinés trois fois (vue et deux ombres), en 7 pièces : au-delà des 3 plus proches, les autres coureurs prennent le modèle allégé de `render/riders/light-assets.ts` (mêmes sommets, 15 % des triangles au plus visé, cadre et roues d'un bloc, ombre du corps seul).
- Sur la NVIDIA T1000 du même ordinateur, 16 coureurs tiennent 60 images/s sans chute (après). Chrome prend l'Intel par défaut.
- Avant de chercher plus loin : rouler seul donne déjà une image sur vingt à 50 ms sur l'Intel.

**Vitesse de la route.** La vue se recalait sur la position publiée toutes les 100 ms telle quelle : la vitesse ondulait de ±15 % dix fois par seconde. Elle vise désormais cette position prolongée du temps écoulé (`render/core/smooth-distance.ts`).

## Les autres coureurs : préparés au fil des images (24 décembre 2026)

- **Écussons et combinaisons** d'un autre coureur : une tranche par image (`render/core/over-frames.ts`), compilés, puis montrés ; le joueur garde les siens tout de suite. De même les poses et l'écusson d'un modèle à pied. La construction s'arrête si le porteur part, change de tenue ou si la vue est jetée.
- **Compiler d'avance** : `compileAsync` écarte chaque maillage hors du champ, pas seulement la racine (`compileUnseen` les y met tous). Et l'échantillon compilé se garde tant que la vue vit : sa matière jetée, le moteur libère le programme. Le vélo de triathlon se compile de même, toutes options dehors. L'ombre reçue (`receiveShadow`) entre dans la clé du programme : au garage, l'échantillon se compile sans, comme les amis.
- **De près à loin et retour** : le corps complet qui porte un dessin est mis de côté, pas détruit ; les 3 derniers seulement, pour borner les textures.
- **Coureurs à pied lointains** : modèle allégé, corps, casquette et cheveux simplifiés chacun à part, mèches fines retirées (78 492 → 9 679 triangles par passe, femme 80 611 → 9 720 ; 2 janvier 2027). Avant les cheveux en mèches et la casquette retravaillée : 62 918 → 12 569. De près, le modèle complet a donc 25 à 30 % de triangles de plus et pèse environ 50 % de plus (`runner.glb` 700 → 1 064 Ko) ; temps d'image non mesuré.
- **Encore d'un bloc** : la simplification du modèle à pied allégé est un seul appel synchrone, 55 à 87 ms sous Node dans un conteneur, une fois par personnage et par vue de la route ; la découper reste à faire.
- **Ni temps d'image ni durée des gels mesurés ici** (conteneur sans carte graphique), rien sur un appareil réel.

## Cadence régulière (13 décembre 2026)

Ce que le coureur appelle des à-coups est d'abord **l'irrégularité** : des images à 17, 33 et 50 ms mêlées, même à 45 par seconde. Sur l'Intel UHD 630, 60 réguliers sont hors d'atteinte (à moitié moins de pixels, 95e centile à 34 ms, seul). La vue passe donc à **30 réguliers** quand plus de 8 % des images arrivent en retard pour 60 (`render/core/frame-cadence.ts`), et la résolution ne baisse plus que si même 30 ne tient pas. Une machine qui tient 60 n'est pas touchée.

Part des images dont l'écart s'éloigne de plus de 5 ms de la médiane (`uneven` du banc), Intel, 1280 × 800 à 150 % (`DPR=1.5`), `VSYNC=1`, `HEADFUL=1`, `dyn=1` :

| | Sans la règle | Avec |
|---|---|---|
| Seul | 45 % | 0 % |
| 16 coureurs (`from=2000`) | 62 % | 4 % |

Reste : avec 16 coureurs, en partant du début du Col, un gel d'environ 0,7 s vers 160 m, **cause inconnue** (processeur libre, le moteur n'y passe que quelques ms ; ni à l'arrêt, ni plus loin, ni avec 3 coureurs). Il existait avant ces changements.

## Lancement : le garage (4 décembre 2026)

Build de production, Chrome sans fenêtre, WebGPU, Intel UHD 630, cache vide, sans réseau. Le garage mettait environ 8,5 s à paraître ; après correction, 2,9 à 3,9 s (un passage à 6,3 s sur machine chargée). Trois causes :

- **Tout le code du monde partait avec le garage** (596 Kio) pour la seule couleur de maillot d'un ami : un module partagé avec le garage n'importe rien qui tire le monde. Vérifier la taille des morceaux après un nouvel import depuis `render/riders/`.
- **Portrait du coureur et construction du monde en même temps que le garage** : ils attendent désormais sa première image.
- **Rendre puis copier un canevas sans `compileAsync`** : la copie attend la compilation du GPU et fige la page (1,2 à 3,4 s pour le portrait).

**Un moteur three.js détruit reste en mémoire** (r186) : il reste abonné à la table d'éclairage partagée. Détruire par `releasable` (`render/core/release.ts`).

## Le garage : chargement et animations (5 décembre 2026)

Intel UHD 630, WebGPU, avant → après ([détail et méthode](audit/2026-12-05/perf-garage.md)).

| Mesure | Avant | Après |
|---|---|---|
| Garage à l'écran, appareil lent simulé (processeur ÷4, 12 Mbit/s) | 5,6 à 6,2 s | 4,9 à 5,3 s |
| Plus longue tâche pendant ce chargement | 1,8 à 2,0 s | 1,4 à 1,6 s |
| Téléchargé avant l'image | 1 473 Kio | 1 163 Kio |
| Garage à l'écran, ordinateur sans bride | 1,4 s | 1,4 s |
| Appels de dessin au repos · porte ouverte | 209 · 366 | 61 · 104 |
| Image au repos, jusqu'à la puce libre | 31 à 35 ms | 29 à 33 ms |
| Processeur par image au repos | 1,7 à 2,6 ms | 1,3 à 1,8 ms |
| Porte qui s'ouvre : image la plus lente | 130 à 210 ms (jusqu'à 1,7 s cache de programmes vide) | 55 à 105 ms |

## Le garage porte ouverte (9 décembre 2026)

Porte levée sur la route au repos, verrière, étagère : 48 appels de dessin au lieu de 61, 13 à 15 % de triangles en plus, démarrage à chaud égal en WebGPU et à +4 % en WebGL2. Il était à +17 % en WebGL2 : quatre matières transparentes différentes, quatre programmes à préparer ([détail](audit/2026-12-09/perf-garage-porte-ouverte.md)). Les voiles transparents du garage passent désormais tous par `render/garage/garage-veil.ts`.

## Le vélo aux vraies cotes (10 décembre 2026)

Cadre redessiné, 20 et 24 rayons, douze pignons, étriers, gaines et cocottes : le vélo passe de 39 000 à 43 000 triangles (+10 %), le garage de 179 000 à 187 000. Banc du garage (`garage-bench`, 1920 × 960, ordinateur), ancien et nouveau modèle en alternance : 49 appels de dessin et 40 à 42 ms par image au repos dans les deux cas. Pas mesuré en sortie ni sur téléphone, où le cycliste est dessiné trois fois : un test borne le vélo à 43 000 triangles (`tools/assets/bike.test.ts`).

## Le monde derrière la porte du garage (12 décembre 2026)

Intel UHD 630, 1920 × 960, avant → après ([détail](audit/2026-12-12/perf-garage-monde-porte.md)). Le monde était dessiné en plein écran pour une ouverture d'un sixième, 30 fois par seconde au repos et à chaque image du garage quand il s'animait.

| | Avant | Après |
|---|---|---|
| Accueil sans rien toucher | 44 à 53 i/s, puce à 87–97 % | 59 i/s, 26 à 46 % |
| Le personnage marche | 17 à 23 i/s | **52 à 53 i/s** |
| Départ (« Rouler » jusqu'à la Sortie) | 19 i/s, pire image 117 ms | 31 i/s, pire image 84 ms (un tour à 183) |

## Montréal en ville (18 décembre 2026)

Lot 1 (immeubles, sol de trottoir, bosquets retirés). Banc de la sortie, Intel UHD 630, WebGPU, 1280 × 800, `course=montreal&from=300`, médiane de 3 passages de 8 s, `origin/main` → avec la ville.

| Mesure | Avant → après |
|---|---|
| Première image | 5,8 → 4,9 s |
| Images par seconde | 67 → 72 |
| Image au 99ᵉ centile | 35 → 19 ms |
| Images de plus de 33 ms | 8 → 1 |
| Triangles | 1,94 → 1,68 million |

- La ville coûte **5 appels de dessin** (2 en vue, 3 en ombres), quatre maillages instanciés (murs, fenêtres, dalles, pignons). Moins d'arbres : elle allège la scène.
- **Ne pas la confier à `NearField`** : découpée par cases de 250 m, ses 4 lots devenaient une quinzaine d'appels de plus, pour peu de triangles. Au loin, `GroundedInstances` retire déjà ce qui n'a pas de sol dessiné.

## Montréal : les plex (24 décembre 2026)

Façades détaillées (plex à escaliers, portes, balcons ; pilastres des grands immeubles). Page d'aperçu (`shot=ride&course=montreal`), 1280 × 720, WebGL2 **logiciel** (conteneur sans carte graphique), `main` → avec les plex.

| Point | Triangles | Appels de dessin |
|---|---|---|
| 500 m | 2,00 → 2,08 millions | 143 → 143 |
| 9 000 m | 1,86 → 2,07 millions | 152 → 155 |
| 11 000 m | 1,92 → 2,01 millions | 125 → 125 |

- **Le temps d'image n'a pas été mesuré** : il faut une carte graphique (banc de la sortie) ou un téléphone. La ville ajoute jusqu'à 215 000 triangles : à vérifier.
- Portes, escaliers et balcons : à moins de 220 m seulement, recompactés dans un seul lot par sorte (`nearby-instances.ts`), sans découpage par cases.
- Les corniches ne portent pas d'ombre : elles en coûtaient 80 000 triangles de plus par image au km 9.

## Montréal : la rue vivante (24 décembre 2026)

Voitures garées, mobilier, jardins. Même page d'aperçu et mêmes conditions que ci-dessus (WebGL2 **logiciel**), avec les plex → avec la rue.

| Point | Triangles | Appels de dessin |
|---|---|---|
| 500 m | 2,08 → 2,13 millions | 143 → 159 |
| 6 000 m | 1,95 → 2,03 millions | 153 → 168 |
| 9 000 m | 2,07 → 2,15 millions | 155 → 173 |
| 11 000 m | 2,01 → 2,07 millions | 125 → 141 |

- **Le temps d'image n'a pas été mesuré** : à vérifier sur un téléphone, avec les plex (`main` → rue : jusqu'à +295 000 triangles et +21 appels).
- Pour tenir le budget : voitures et mobilier à moins de 170 m, ombres aux seules voitures.

## Montréal : carrefours et ruelles (24 décembre 2026)

Mêmes conditions (WebGL2 **logiciel**), avec la rue → avec les carrefours.

| Point | Triangles | Appels de dessin |
|---|---|---|
| 500 m | 2,13 → 2,15 millions | 159 → 164 |
| 6 000 m | 2,03 → 2,04 millions | 168 → 173 |
| 9 000 m | 2,15 → 2,11 millions | 173 → 178 |
| 11 000 m | 2,07 → 2,09 millions | 141 → 147 |

- Dans le budget fixé (+40 000 triangles, +12 appels). **Le temps d'image n'a pas été mesuré.**

## Montréal : les signatures (24 décembre 2026)

Mêmes conditions (WebGL2 **logiciel**), avec les carrefours → avec les signatures.

| Point | Triangles | Appels de dessin |
|---|---|---|
| 500 m | 2,150 → 2,153 millions | 164 → 169 |
| 6 000 m | 2,043 → 2,048 millions | 173 → 181 |
| 9 000 m | 2,113 → 2,116 millions | 178 → 185 |
| 11 000 m | 2,092 → 2,095 millions | 147 → 152 |

- Dans le budget fixé (+40 000 triangles, +12 appels). **Le temps d'image n'a pas été mesuré.**

## Montréal : l'hiver dans les rues (24 décembre 2026)

Mêmes conditions (WebGL2 **logiciel**), avec `hiver=1`, avant → avec l'hiver.

| Point | Triangles | Appels de dessin |
|---|---|---|
| 500 m | 2,153 → 2,163 millions | 168 → 171 |
| 6 000 m | 2,048 → 2,056 millions | 181 → 186 |
| 9 000 m | 2,116 → 2,136 millions | 185 → 192 |
| 11 000 m | 2,095 → 2,109 millions | 150 → 157 |

- Dans le budget fixé (+40 000 triangles, +12 appels). Hors saison, rien ne change. **Le temps d'image n'a pas été mesuré.**
- Ombres aux seules déneigeuses ; ni les bancs de neige ni les guirlandes n'en portent.

## Montréal : le jour de course (24 décembre 2026)

Mêmes conditions (WebGL2 **logiciel**), avec l'hiver dans les rues → avec le jour de course. Distances comptées depuis le départ.

| Point | Triangles | Appels de dessin |
|---|---|---|
| 0 m (départ) | 2,095 → 2,122 millions | 154 → 161 |
| 500 m | 2,153 → 2,180 millions | 169 → 172 |
| 6 000 m (loin) | 2,048 → 2,048 millions | 181 → 181 |
| 12 400 m | 2,118 → 2,142 millions | 170 → 178 |
| 12 500 m | 2,109 → 2,121 millions | 173 → 172 |

- Dans le budget fixé (+80 000 triangles, +16 appels près de la ligne ; rien au-delà de 450 m). En hiver avec Noël, le même point descend (2,546 → 2,445 millions) : rues et décor sont retirés de la zone. **Le temps d'image n'a pas été mesuré**, et le public s'anime à chaque image.

## Mont-Tremblant : la rue vivante (25 décembre 2026)

Mêmes conditions (WebGL2 **logiciel**), avant → après. Distances comptées depuis le départ.

| Point | Triangles | Appels de dessin |
|---|---|---|
| 60 m (station) | 1,924 → 1,936 millions | 180 → 183 |
| 1 100 m (bas de la montée Ryan) | 1,793 → 1,802 millions | 133 → 136 |
| 3 000 m (montée Ryan) | 2,242 → 2,242 millions | 190 → 188 |
| 59 100 m (rue de Saint-Jovite) | 1,884 → 1,894 millions | 163 → 166 |
| 75 000 m (chemin Duplessis) | 2,245 → 2,245 millions | 106 → 106 |
| 60 m, l'hiver | 1,912 → 1,919 millions | 178 → 180 |

- Dans le budget fixé (+60 000 triangles, +10 appels). Six maillages au plus, dessinés à moins de 220 m, sans ombre portée. Le placement prend environ 0,12 s à la construction de la vue, par petites tranches (11 ms au plus, sur le poste de développement). **Le temps d'image n'a pas été mesuré**, ni rien sur un téléphone.

## Mont-Tremblant : les bâtiments (25 décembre 2026)

Mêmes conditions (WebGL2 **logiciel**), avec la rue vivante → avec les façades. Points pris près des maisons, caméra posée au bord de la route.

| Point | Triangles | Appels de dessin |
|---|---|---|
| 59 300 m (rue Saint-Jovite) | 1,909 → 1,951 millions | 170 → 178 |
| 59 560 m | 1,962 → 2,005 millions | 154 → 162 |
| Commerces de Saint-Jovite, de face | 1,623 → 1,669 millions | 123 → 131 |
| Grand bâtiment à toit plat | 1,830 → 1,871 millions | 168 → 176 |
| Maison du chemin Duplessis | 1,894 → 1,898 millions | 158 → 163 |
| Station | 1,955 → 1,974 millions | 257 → 264 |
| Saint-Jovite, l'hiver | 1,616 → 1,661 millions | 120 → 128 |

- Dans le budget fixé (+60 000 triangles, +10 appels). Les détails et les pignons sont sept lots et un, dessinés à moins de 220 m, sans ombre portée ; les recouper par cases de terrain coûtait jusqu'à +76 appels. La construction prend environ 0,1 à 0,2 s de plus, par tranches d'environ 5 ms une fois le code chaud (24 ms pour la première, sur le poste de développement). **Le temps d'image n'a pas été mesuré**, ni rien sur un téléphone.

## Sol moins uni (18 décembre 2026)

Matière peinte au chargement sur la route, le bas-côté et les prés, plus cailloux, touffes et feuilles mortes au bord des routes. Banc de la sortie, Intel UHD 630, WebGPU, 1280 × 800, `christmas`, serveur de dev, `origin/main` → avec le sol, médiane de 3 passages de 25 s, sans autre mesure ni calcul sur la machine.

| Qualité haute, images non plafonnées | Avant → après |
|---|---|
| Images par seconde | 72 → 70 |
| Images de plus de 33 ms | 2 → 5 |
| Pire blocage après la première image | 210 → 290 ms |
| Temps bloqué dans les 30 s qui suivent | 0,7 → 0,9 s |
| Première image | 12,1 → 13,7 s |

En qualité basse, aucun écart mesurable. En qualité haute cadencée à l’écran : 60 images par seconde des deux côtés.

- **Ce qui reste à la charge du sol** : un blocage d’environ 0,3 s, une seconde après la fin du décor lointain (cause inconnue : l’attente est hors du code de l’application), et une première image plus tardive d’environ 1,5 s (peinture des tuiles et programmes plus longs à compiler ; en serveur de dev, à revérifier sur la version construite).
- **Ne renvoyer à la carte graphique que les instances dessinées** (`updateRanges`) : sans cela, chaque recopie des lots renvoyait toute leur capacité (150 à 240 ms d’envois sur 8 s de route au lieu de 20), et les blocages montaient à 600 ms.
- **Comparer depuis l’ouverture de la page**, pas sur la seule fenêtre mesurée : les deux versions bloquent à la fin du décor lointain ; qu’elle tombe avant ou après la 5e seconde faisait croire à un gel nouveau.

## Lumière, facettes et pré plus dense (19 décembre 2026)

Soleil plus fort, une nuance par facette, et un pré plus fourni (herbes basses, buissons, arbres et rochers isolés). Banc de la sortie, Intel UHD 630, WebGPU, 1280 × 800 à 150 % (`DPR=1.5`), `VSYNC=1`, `dyn=1`, `christmas`, `pret`, 60 s, sans fenêtre (en vraie fenêtre, Chrome cessait de dessiner une fenêtre recouverte : passages coupés au bout de 400 s), avant et après **en alternance**, sans autre mesure sur la machine.

| Images de plus de 33 ms, deux paires | Avant | Après |
|---|---|---|
| Alpe d'Huez (3 km) | 79 · 85 | 122 · 104 |
| Col des Érables (1,5 km) | 81 · 101 | 59 · 75 |

Images par seconde 55 à 57 des deux côtés, irrégularité (`uneven`) 4 à 8 % des deux côtés. Triangles + 9 % (2,39 → 2,61 M).

- **Ce qui coûte, ce sont les herbes, pas les buissons** (mesures isolées sur l'Alpe, même série) : buissons seuls 14 images de plus de 33 ms, densité d'avant 7 et 15, herbes de l'essai seules (2 000 essais par morceau, portée 120 m) 50, et le temps du monde au 95e centile 17 → 22 ms : toutes les 16 m, le décor recopie ses lots, et trois fois plus d'herbes, c'est trois fois plus à recopier. Dosage retenu : 1 500 essais par morceau (900 avant, 3 200 dans l'essai), portée 100 m, bande 60 m.
- **Semer les herbes par tranches** (`tuftSteps`, 200 essais par tranche, à la suite des abords) : gardé, il ne change rien au rendu, mais ne retire pas le surcoût, qui vient de la recopie des lots et du dessin.
- **Les mesures d'une série à l'autre ne se comparent pas** : le même avant est passé de 40 à 56 images par seconde entre deux séries de l'après-midi (état de la machine, alimentation probablement). Seules les paires alternées comptent.

## Sur mobile (19 décembre 2026)

Pixel 9 réel et relevés des téléphones ([détail, méthode et limites](audit/2026-12-19/perf-mobile.md)).

- **Sortie** : environ 30 images par seconde, limitées par le **processeur** ; baisser la netteté n’y change rien. +14 à +27 % entre le 17 et le 19 décembre.
- **Garage** : à l’écran en 2,3 s (1,2 s au retour), puis **environ 47 s d’à-coups** (gels jusqu’à 1,9 s) pendant que le monde se construit derrière, à chaque visite, avant que la porte s’ouvre. C’est le premier axe à traiter.
- **Mesurer sur téléphone** : noter la température et la fréquence autorisée des cœurs, et regarder une photo du vrai écran.

## Montagnes d'une seule matière (25 décembre 2026)

Le relief lointain, les massifs mesurés et la chaîne inventée partagent une matière Lambert à une couleur par facette (`far-relief.ts`) ; le pré perd son bruit au pixel (`meadowRelief`) et fond vers cette couleur entre 250 et 700 m. Mesures et limites : [audit du 25 décembre](audit/2026-12-25/montagnes-coherentes.md).

- **En roulant : mêmes triangles, un appel de dessin de moins** qu'avant.
- **Une matière à préparer sans la montrer** se pose sur un maillage nul qui se cache après son premier dessin (`Terrain.warmGround`) : elle ne coûte plus d'appel ensuite.

## Ce qui reste à faire, par gain attendu

0. **Le départ du garage** reste à 31 images par seconde sur Intel : quand la caméra avance, les deux scènes se dessinent en entier.
1. **Les cartes, une à la fois** : classement et suite dans [docs/audit/2026-12-06/perf-cartes.md](audit/2026-12-06/perf-cartes.md). Alpe d'Huez corrigée (bruits de roche dans un cube précalculé, 3 à 9 ms par image) ; il reste son coût fixe de 17 ms et, ensuite, Montréal.
2. **Les gels qui restent** (Intel, `VSYNC=1`) :
   - au Tremblant, des images de 100 à 500 ms tout au long de la route, très variables d'un passage à l'autre, et à l'Alpe de 100 à 130 ms après la 30e seconde, avec ou sans la correction 3 : **cause inconnue**, sans compilation en cause à l'Alpe ;
   - les premières secondes : la préparation des programmes finit 6 à 14 s après la première image, et ce qu'on croise avant compile encore (au Tremblant, les panneaux vers 100 m) ;
   - les variantes d'ombre ne sont pas préparées (une compilation vers 500 m au Tremblant) ;
   - en WebGL2, des gels subsistent à Montréal (6 par minute).
3. **Téléphone** (à vérifier sur le Pixel 9) : le cycliste (88 000 triangles, dessiné trois fois), les villages (220 000 triangles, animés, hors du `NearField`), les routes (270 000 triangles), et le temps processeur de three.js.

## Règles à suivre (chacune vient d'une mesure)

### Dessin et ordre

- **Un maillage qui couvre tout le réseau a un rang de dessin explicite** (`renderOrder`). three.js classe les objets sur le centre de leur sphère englobante : pour un tel maillage, il est à des kilomètres, parfois derrière la caméra. Le relief lointain (129 000 triangles) passait alors pour le plus proche, coloriait tout le sol en premier (33 ms à Montréal) et le vrai sol recoloriait par-dessus. Constantes : `BACKDROP_RENDER_ORDER`, `GROUND_PLANE_RENDER_ORDER` (`render/world/terrain.ts`).
- **Un nouvel itinéraire agrandit le réseau et déplace le centre** de tous ces maillages : un défaut d'ordre peut apparaître sur un parcours qu'on n'a pas touché, et ne se voir que dans un sens.

### Pixels (le poste principal sur un GPU intégré)

- **Pas de bruit calculé au pixel** (`mx_noise_*`) sur une grande surface : le lire dans la texture précalculée (`render/core/noise-texture.ts`). Pour les prés, nuages et asphalte : ~1/3 de l'image sur Intel, 33 → 46 images par seconde et compilation 15,7 → 7,6 s (2/12).
- **Les bruits de la roche se lisent dans un cube précalculé** (`cubeNoise`, 64³, 6/12) : la texture de plan (`tiledNoise`) ne varie pas avec la hauteur et rayerait les parois. Hors de toute branche `If` ; un décalage par bruit pour qu'ils restent indépendants. Alpe d'Huez, 5,9 km : 34 → 25 ms ; WebGL2 28 → 40 i/s.
- **Un matériau coûteux ne sert que là où il se voit, triangle par triangle.** Une branche `If` ne suffit pas : un rendu logiciel exécute les deux côtés, et ce qui est hors de la branche est payé partout. D'où un matériau sans roche hors des vraies montagnes (28/11), puis, le 4/12, partout où elle ne peut pas paraître : le processeur range les triangles de chaque morceau en deux groupes (`groupByRock`), d'après les bornes des bruits du matériau (`rockFreeNy`, `WALL_MARK_MIN`, à côté du matériau dans `render/core/shade.ts`). Image identique ; à Tremblant, 22 triangles sur 47 000 autour du départ pouvaient montrer de la roche. Coût : un appel de dessin de plus par morceau mixte (une cinquantaine au pied des parois de l'Alpe).
- **Tout nouvel effet qui ne se voit que par endroits** (neige, eau, boue) suit la même règle, et ses bornes se calculent à partir des mêmes constantes que son shader.
- **Une scène dessinée sous une autre ne calcule que ce qu'on en voit, à sa propre cadence** (porte du garage) : `setScissor` sur l'ouverture (`render/core/canvas-clip.ts`), 10 images par seconde au repos, et un test qui prouve par lancer de rayons que tout le reste est opaque (`render/garage/garage-opening.test.ts`). Accrocher son dessin à chaque image de la scène du dessus doublait le coût (12/12).
- **Rien ne se redessine hors champ** : l'écran géant du vélodrome, redessiné deux fois par seconde même invisible, figeait une image sur deux sur Intel (28/11).

- **Réunir des maillages leur ôte leur ordre de dessin.** three.js dessine les objets opaques du plus proche au plus lointain ; une fois la pièce du garage fusionnée, sol et murs étaient coloriés avant les meubles puis recoloriés : 31 → 41 ms par image sur Intel alors que les appels de dessin tombaient de 209 à 60. Les grandes surfaces vont dans un groupe à part, dessiné après (`renderOrder`) : 29 ms (5/12).
- **Une texture peinte qui s'anime ne se repeint pas.** Le tableau du garage, 1 024 × 640 renvoyés au GPU à chaque image, coûtait 20 ms par image ; son dessin se découvre désormais en étirant un plan et sa texture (5/12).

### Objets, appels de dessin, processeur

- **Tout décor fixe passe par `NearField`** (`render/world/near-field.ts`) : un lot d'instances couvrant tout le réseau est dessiné en entier partout, ombres comprises. À Tremblant, 884 → 280 appels (3/12).
- **Un panneau, un matériau, un appel de dessin** (3/12).
- **Les lots d'instances restent sur le GPU** (`keepInstancesOnGpu`) : sinon three.js r186 renvoie à chaque dessin les matrices des lots de moins de 1 024 instances, 35 à 40 % du temps processeur (3/12).
- **Les positions de la scène se calculent une fois par image**, pas une fois par passe (`renderWithSingleMatrixPass`) : sur Pixel 9, ce calcul pesait environ 35 % du processeur.
- **Les volumes fixes d'un décor se réunissent** (`mergeStatic`, `render/core/merge-static.ts`) : couleur dans les sommets, un maillage par pièce mobile (5/12).
- **Ce qui est derrière un mur ne projette pas d'ombre** si rien ne la reçoit : les amis du garage coûtaient leur double.
- **Une ouverture de porte, de panneau ou de placard ne crée rien** : objets prêts et cachés, repeints au besoin, préparés après la première image (5/12).
- **Un calcul fait au lancement ne tâtonne pas** : la bissection à 60 tours des profils de la Route arc-en-ciel pesait environ 0,35 s au démarrage (processeur ÷4) ; la réponse suit la pente en ligne droite, deux essais suffisent (5/12).
- **Viser les appels de dessin avant les triangles.**
- **Les maillages qui partagent une matière se réunissent** (`mergeSharedMaterial`, `render/core/merge-shared-material.ts`, 22/12) : à la différence de `mergeStatic`, ni couleur ni matière ne changent, seuls se réunissent ceux qui ont la même matière, les mêmes attributs, la même ombre et le même ordre de dessin. La route passe de 15 à 9 dessins (les deux côtés de chaque bas-côté, les deux bords blancs, l'accotement asphalté avec la chaussée) et **les lacs de 16 à 1** (22 lacs de 20 km de large au Col, dont seize dans le champ à la fois, la brume trop fine pour cacher les lointains) pour environ 26 000 triangles de plus quand on tourne le dos aux lacs. Col, Noël, 1280 × 720, par image dessinée : 250 → 231 appels (202 + 48 → 183 + 48) ; `drawCalls` du banc 282 → 262 (WebGPU), 244 → 223 (WebGL2, 915 × 412) ; temps processeur à l'image (`render95`) 6,8 → 6,6 ms et 7,9 → 7,3 ms, **dans le bruit d'un passage unique** : l'effet attendu est d'environ 0,6 ms sur ordinateur (19 appels × 30 µs), 2 à 3 ms sur téléphone, non mesuré. Image identique pixel pour pixel sur la route (les écarts du banc sont ce qui s'anime : cycliste, nuages, ombre du cycliste).
- **Ce qui reste des 231 appels** (Col, Noël) : Noël 41 (formes simples et guirlandes par case de 300 m : des cases de 900 m ne retirent que 2 appels de vue et font passer les instances de 120 à 333), terrain 42 (une trentaine de morceaux lointains de 113 sommets, que la diffusion en continu remplace un à un), lieux et panneaux 35 (quinze panneaux de 24 sommets à image propre), décor 26, clôtures 18, route 9, ville 10. Le profil processeur (WebGL2, 915 × 412) ne montre aucun poste dominant : mise à jour des liaisons par objet 213 ms, parcours de la scène 150 ms sur 8,4 s, le reste en miettes. Les réduire encore demande un lot dynamique par forme (une seule liste d'instances à portée du cycliste, au lieu d'une case par forme) : il fait perdre l'élagage par case, donc plus de sommets pour la carte graphique, déjà la limite de l'Intel UHD 630.
- **Les morceaux de relief en maille fine gardent chacun leur maillage** : réunis dans un `BatchedMesh`, chaque remplacement figeait l'image de 100 à 600 ms sur Intel (un tampon réécrit pendant que le GPU le lit). Gain en WebGL2 seulement, compilation doublée. **Les morceaux grossiers qui n'ont que le pré se réunissent par tuiles de 4 × 4** (512 m, `Terrain.flushTiles`) : un maillage neuf à chaque changement, jamais un tampon réécrit. Le Col, Noël, 1280 × 720, par image : 231 → 205 appels de dessin (`draws=1`), `drawCalls` du banc 262 → 199 (WebGPU), 223 → 196 (WebGL2 915 × 412), `render95` 6,7 → 5,8 ms à 45 km/h (deux passages de chaque côté ; un troisième passage de l'ancien code, perturbé par une charge étrangère, écarté), triangles +1,7 % (les tuiles dessinent un peu de sol hors du champ). Même gel de 52 ms au plus à 45 km/h avant et après (cause non cherchée : elle est là sans les tuiles), `world95` 4,6 → 4,2 ms. Image comparée avant/après : le sol est identique, seuls l'animé diffère (cycliste, nuages, guirlandes, branches). Les morceaux fins (11 appels le long de la route) restaient un par morceau : une tuile fine de 4 × 4 renverrait plus d'un Mio (16 × 1 217 sommets × 17 attributs) à chaque morceau neuf.
- **Les morceaux fins qui n'ont que le pré se réunissent par tuiles de 2 × 2** (256 m, `FINE_TILE_CHUNKS`, 22/12) : au plus 330 Kio refaits par morceau neuf, même méthode (maillage neuf, jamais un tampon réécrit). Col, Noël, 1280 × 720, par image dessinée : le relief passe de 26 à 16 appels ; `drawCalls` du banc 217 → 205 (WebGPU, trois passages alternés de chaque côté), `render95` 6,0 → 5,6 ms, triangles +0,5 %, image à 50e/95e centile identique (17,1 / 18,3 ms : le GPU intégré reste la limite).
- **Une boîte à une matière par face fait un appel par matière, pas par face** (`boxByFace`, `render/core/geometry-utils.ts`, 22/12) : un tableau de six matières dessine six objets même quand quatre sont la même. Les faces de même matière se suivent maintenant dans l'index et ne font qu'un groupe : la banderole des portiques, le panneau de Marie et le tableau des tours du vélodrome passent de six appels à deux (l'index est réordonné : les faces de même matière deviennent voisines, même séparées dans la boîte). Aucun triangle de plus, image identique. Les guirlandes de Noël (cordon, ampoules, halos) sont trois programmes différents : rien à y réunir. Réunir les lots de petits objets (clôtures, Noël, bord de route) en cases plus larges économiserait quelques appels mais ferait dessiner plus de sommets au GPU intégré : écarté.

### Programmes graphiques (les gels à la première apparition)

- **Tout se prépare après la première image**, en tâche de fond (`compileRest`, `render/core/precompile.ts`) : `compileAsync` ne prépare que ce qui est affiché et dans le champ, et un panneau rencontré plus loin figeait l'image de 0,1 à 0,35 s sur Intel.
- **Un objet par forme de programme, jamais un par panneau** : préparer les 342 combinaisons envoyait toutes les images à la puce (156 Mio de plus) ; en réunissant les matériaux qui ne diffèrent que par leur image, 91 objets, 12 à 35 Mio.
- **Tous les réglages simples du matériau entrent dans cette forme**, et le fait d'être un lot d'instances : une clé trop grossière laissait un matériau se compiler en route.
- Un matériau à nœuds (`colorNode`…) a toujours son programme à lui : en créer un par objet coûte une compilation par objet.
- **Chaque lot d'instances se prépare à part** (`compileNearbyLots`, 22/12) : three.js r186 ajoute l'identité d'un `InstancedMesh` à la clé de son état de nœuds (`RenderObject.getMaterialCacheKey`), donc le programme est partagé et préparé, mais **le premier dessin de chaque lot construit son état : 8 à 9 ms** (2 ms pour une guirlande à matière simple). Une case de Noël de 300 m qui entre dans le champ apporte huit à dix lots d'un coup : **un gel de 52 ms à 45 km/h au Col, à 314 m (un second de 35 ms à 424 m)**, au même endroit à chaque passage, aussi à 30 km/h (donc lié au lieu, non au temps). Le profil ne montre aucune fonction dominante ; la cause se lit en journalisant les objets dessinés pour la première fois (`nodes.getForRender` ≈ 9 ms chacun). Après la préparation du reste, un tour de fond prépare les lots à moins de 1 400 m de la caméra, du plus proche au plus lointain, 30 ms entre deux, en relevant la liste à l'endroit où est le cycliste tous les 32 lots. Préparer tous les lots du monde (6 153 au Col) prenait 4 min : d'où la portée. Col, Noël, 1280 × 720, WebGPU, `VSYNC` du banc, 45 km/h sur 30 s : image maximale **52,5 ms → 18,9 / 19,2 ms** (une première passe a donné 25,7 ms), images de plus de 33 ms 2 → 0. Non mesuré : téléphone (le tour relève la scène entière toutes les 1 à 2 s : quelques ms sur ordinateur, ×4 prévus), GPU intégré réel. **Le relevé des lots proches (`instancedSteps`) se fait par tranches** (22/12) : il mettait à jour les matrices des 13 000 objets du Col (6 ms sur ordinateur) puis les parcourait (2 ms) d'un bloc, à chaque tour (toutes les secondes environ) : une tranche de 4 à 9 ms, soit 20 à 30 ms ×4 sur un téléphone. Il n'y touche plus (le moteur tient les matrices à jour à chaque image) et parcourt la scène par paquets de 1 024 objets : plus longue tranche 3,7–9 → 0,2–0,7 ms sur ordinateur (microbanc de Node, scène de 13 000 objets dont 6 400 lots, dix relevés).

### Résolution

- La résolution dynamique ne descend pas sous 1 pixel par point : plus bas, l'image est floue sur téléphone (3/12).

## Mesuré et écarté (ne pas refaire sans élément nouveau)

| Essai | Résultat |
|---|---|
| Flou du HUD | environ 1,5 ms |
| Ombres en 1024, sans PCF, sans MSAA | 1 à 3 ms, image dégradée |
| Route découpée en tuiles | rien |
| Silhouette allégée du cycliste pour les ombres | 0 à 3 %, dans le bruit de mesure |
| Attendre `onSubmittedWorkDone` à chaque image du banc pour supprimer les gels du mode sans limite | aucun effet fiable (Montréal 36 → 37 gels, Alpe 33 → 1 puis revenu) |
| Gels « tous les 16 m » imputés à la mise à jour du sol et du décor | fausse piste : la couper réduisait surtout ce qu'il y avait à dessiner |
| Montréal lent à cause de son décor, des ombres, du processeur ou de WebGPU | non : passes d'ombre 0,5 ms, même lenteur en WebGL2, processeur en attente |

## Méthode

### Le banc

`tools/perf/` fait rouler la vraie `RideView` dans Chrome sans fenêtre, par défaut sans synchronisation verticale (bon pour les images par seconde, **pas pour les gels** : `VSYNC=1`). Serveur de dev lancé, puis :

```bash
PORT=5199 node tools/perf/run-bench.mjs "course=montreal&from=100&speed=0&seconds=10" 1 1920 960
```

`garage-bench` ne dessine pas le monde derrière la porte : pour l'accueil tel que le coureur le voit, mesurer la vraie page avec `tools/perf/garage-page.cjs` (build de production servi). Le garage a son banc : `PAGE=garage-bench` (démarrage puis repos, marche, écriture au tableau, porte), et son chargement réel se mesure sur le build avec `tools/perf/garage-load.mjs`. La marche à suivre pour toute scène animée est dans le skill `.claude/skills/scenes-animees/`.

| Besoin | Paramètre |
|---|---|
| Mesure ordinaire en roulant | `course=…&seconds=60` |
| **Gels** : images cadencées comme à l'écran | variable `VSYNC=1` (`HEADFUL=1` : dans une vraie fenêtre) |
| Programmes compilés d'un bloc en route, et fin de leur préparation | champs `blockingPipelines` (WebGPU) et `restMs` du résultat |
| Ne rouler qu'une fois tous les programmes préparés | `pret=1` |
| À l'arrêt à un endroit | `speed=0&from=<mètres>` |
| **Temps de chaque passe et des gros dessins sur la puce graphique** | `gpu=1&from=<mètres>` (WebGPU) |
| Appels de dessin, triangles, envois au GPU par partie du monde (par image dessinée, vue et ombres) | `draws=1` ; `draws=2` ajoute une ligne par objet (matière, sommets, instances) |
| Fonctions du moteur pendant les images de plus de 100 ms (seuil réglable : `hitches=40`) | `hitches=1` |
| Images lentes (seuil en ms, défaut 100) avec leur heure, leur distance et le temps processeur de l'image : un gel dont le processeur est petit vient d'un premier dessin | `slow=25` |
| Coût de chaque partie du monde, masquée tour à tour | `ablate=1` (indicatif, voir les pièges) |
| Profil processeur | variable `PROFILE=1` |
| Image de fin de passage | variable `SHOT=fichier.png` |
| Carte dédiée, rendu logiciel de la CI | variable `GPU=high`, `GPU=soft` |
| Profil mobile, repli WebGL2 | `quality=low` avec 915 412, `webgl=1` |

### Enquêter sur un itinéraire lent

1. Mesurer à l'arrêt à plusieurs endroits, avec un **itinéraire témoin au même passage** (le Col), puis 60 s en roulant.
2. Changer la taille (1920 × 960 puis 960 × 480). Si le temps d'image suit le nombre de pixels, c'est la puce graphique qui colorie (Montréal avant le 4/12 : 61 puis 24 ms ; le Col : 23 ms en 1920 × 960).
3. Un profil processeur dominé par `submit`, `getCurrentTexture`, `drawIndexed` ou `setVertexBuffer` veut dire que le processeur **attend** la puce graphique.
4. `gpu=1` : lire le palier où le temps saute, puis les dessins « seul » et « sans lui ». « Seul » élevé : ses pixels coûtent. En plus tôt dans la liste et « z de tri » négatif : il est dessiné avant ce qui le cache.
5. Confirmer la cause par un essai qui la supprime, et comparer les images (`SHOT`).

### Pièges

- **À l'arrêt, mesurer avec `pret=1`** : sinon la préparation des programmes finit pendant la mesure et un même point donne de 132 à 244 appels de dessin et deux régimes (14 ou 30 ms). `tools/perf/survey.mjs` fait le tour des cartes (voir le rapport du 6/12).

- **Sans synchronisation verticale, le temps processeur d'une image devient celui de l'attente** dès que la file se remplit : la même scène immobile donnait 1 ms puis 15 ms quelques secondes plus tard. Attendre `onSubmittedWorkDone` à chaque image (`garage-bench`).
- `tools/audit/serve.mjs` garde en mémoire les fichiers compressés : le relancer après chaque reconstruction.
- **La première mesure après un démarrage ou une modification est fausse** (Vite réoptimise) : la jeter.
- **Sans synchronisation verticale, le banc fabrique des gels** : certains passages montrent une image figée de 0,5 à 1 s toutes les 2 s en roulant (33 à 42 par minute), d'autres du même code aucune. Plus de 200 images sont alors en attente d'affichage. Mécanisme inconnu ; avec `VSYNC=1`, ils disparaissent.
- **Les gels se comptent sur plusieurs tours alternés** : au Tremblant, le même code donne de 4 à 23 images de plus de 100 ms par minute.
- Instrumenter une fonction du moteur dans le banc part de celle que porte l'objet, pas de celle de sa classe : sinon `keepInstancesOnGpu` saute et des compilations inexistantes apparaissent (corrigé le 4/12).
- **Masquer des parties ou changer un réglage en cours de page donne des chiffres instables ou muets** (4/12 : environ 60 ms quel que soit l'objet masqué). Ne pas conclure d'un masquage seul ; l'horodatage des passes tranche.
- Sur un portable à deux cartes, Windows donne au navigateur la puce intégrée. `GPU=high` mesure l'autre. Le coureur peut forcer la carte dédiée : Paramètres → Système → Affichage → Graphiques.
- Un `+` dans la requête du banc devient un espace : séparer les listes par des virgules.
- Sous Git Bash, `timeout` peut laisser tourner le banc (node et Chrome), qui fausse les mesures suivantes : vérifier les processus après une interruption.
- D'autres travaux sur la même machine faussent les mesures : alterner les variantes sur plusieurs tours.
- **Un même code donne parfois deux régimes** : 60 s en roulant sur le Col, 39 ou 46 images par seconde ; à l'arrêt à 3 km, de 39 à 47 (appels de dessin différents à la dernière image). Au moins trois tours alternés avant de conclure à un écart de quelques images.
- Sur Pixel 9 : `navigator.gpu` existe mais `requestAdapter()` rend `null` (WebGL2) ; environ 40 images par seconde à froid, 28 après quelques minutes (chauffe).

## Penderie du garage et photos du vestiaire (15/12/2026)

La penderie bleue (portes ouvertes, miroir, jusqu'à quatre maillots pendus aux couleurs de ceux qu'on possède) remplace le placard. Mesuré sur l'Intel UHD 630, Chrome sans fenêtre.

- **Garage au repos** (`PAGE=garage-bench`, 1280 × 800, sans synchronisation verticale, deux tours alternés avant / après) : 47 → 50 appels de dessin avec un maillot pendu (+76 triangles) ; image au 50e centile 24,6 → 24,9 ms, au 95e 26,3–26,6 → 26,6–26,7 ms ; processeur inchangé (1,1–1,2 ms). Chaque maillot de plus ajoute deux appels (le maillot, son cintre) : 56 avec quatre. Les cintres ne projettent pas d'ombre.
- **Vestiaire ouvert, photos des cases** (vraie page, serveur de dev, 1280 × 800 et 844 × 390) : le studio (un second moteur de rendu, chargé à l'ouverture, rendu à la fermeture) photographie toutes les cases en 3,5 à 5 s ; images cadencées comme à l'écran, les plus longs écarts entre deux images sont de 270 à 470 ms, autant qu'au repos (210 à 270 ms).
- **Piège de mesure** : sans synchronisation verticale (`--disable-gpu-vsync`), le garage occupe la puce graphique sans relâche et la copie de chaque photo (`drawImage` d'un canevas WebGPU, qui attend la puce) gèle la page 2,5 à 5 s. Avec la synchronisation, rien de tel. Ni `createImageBitmap` ni le repli WebGL2 du studio n'y changeaient rien. Si des gels apparaissent sur un appareil lent, la piste est une lecture asynchrone (`readRenderTargetPixelsAsync`).
- Non mesuré : téléphones réels, et le chargement du garage (la penderie ne charge rien de plus).

## Zoom du garage : rien derrière la porte, le vestiaire préparé d'avance (17/12/2026)

Le zoom vers le vestiaire, le vélo ou la vitrine saccadait : le monde derrière la porte se redessinait 10 fois par seconde (16 à 23 ms par dessin, contre 3 à 7 ms pour l'image du garage), et le vestiaire fabriquait ses photos pendant le glissement. Mesuré sur l'Intel UHD 630, Chrome sans fenêtre, 1280 × 800, vraie page (script de mesure : images d'écran, tâches longues, boucles `requestAnimationFrame` par origine).

- **La route derrière la porte est une image fixe tant que la sortie ne commence pas** (`composition/door-world.ts`) : dessinée une fois à l'ouverture de la porte (ou au changement de parcours), puis plus rien au repos, en marche, en zoom (`GarageView.zoomed`) ou en rendu logiciel. Elle n'est redessinée que si la fenêtre change de taille (canevas effacé, porte ailleurs) ou si le cadrage du garage change hors zoom, et pendant le départ (« Rouler ») : 30 par seconde, puis image par image quand la caméra avance. Pendant un zoom (vestiaire, vélo, vitrine), la porte reste en partie à l'écran : l'image n'est pas redessinée mais déformée en CSS pour la suivre (`doorWarp`, corrigé le 19/12 : elle restait à son ancienne place). Le monde n'y est plus animé au repos (c'était la décision du 10/12 : « vivant »).
- **Vestiaire préparé** (`app/wardrobe-preload.ts`) : les photos des cases de l'ouverture se font ou se lisent du cache avant que l'écran de chargement du garage se retire (étape « On range la penderie », plafonnée à 4 s : au-delà, elles finissent derrière), puis le studio est rendu. Mesuré le 17/12 sur Chrome de bureau, build de production, cache vide : garage affiché à ~4,5 s avant, ~6,5 à 8 s après (+395 Kio pour le studio). Une fois par chargement de la page, jamais si le vestiaire s'ouvre entre-temps, jamais en rendu logiciel.

| Processeur ×1 | Avant | Après |
|---|---|---|
| Vitrine, ouverture | 57 i/s, un gel de 150 ms | 59 i/s, un gel de 83 ms |
| Vestiaire, ouverture | 43–46 i/s, p95 33 ms, gel de 350 à 617 ms, tâches longues de 85 à 239 ms | 58 i/s, p95 17 ms, gel de 134 ms, une tâche longue de 54 ms |

Processeur ralenti ×4 (appareil lent simulé, indicatif) : vitrine 1,3 → 23 i/s, vestiaire 1,4 → 45 i/s à l'ouverture.

- **Mesuré après coup** (vraie page, 1280 × 800) : 0 dessin de la route en 5 s au repos (216 pendant un départ de 8,4 s, soit environ 26 par seconde) ; 2 dessins après un changement de taille de fenêtre ; la route reste visible par la porte après coup.
- **Caméra du vestiaire** : elle partait quand le personnage était revenu de la penderie, environ 4,7 s après le toucher (la vitrine : 0,35 s). Elle part maintenant tout de suite (`GarageDressing.open`) : le personnage entre dans le cadre en marchant. 
- **Écarté** : le calcul du cadrage à chaque image (`focusFrame`) coûte 0,03 à 0,05 ms.
- Non mesuré : Pixel 9, iPhone et iPad réels, Safari.

## Vitrine des défis (15/12/2026)

La vitrine murale au-dessus du tableau (22 places : coupes, médailles et énigmes sous verre) remplace l'étagère à trophées. Mesuré sur l'Intel UHD 630, Chrome sans fenêtre.

- **Garage au repos** (`PAGE=garage-bench`, `scene=repos`, 1280 × 800, sans synchronisation verticale comme la penderie, deux tours alternés avant / après, huit défis réussis des deux côtés) : 50 → 54 appels de dessin (+876 triangles) ; image au 50e centile 24,8 → 24,9–25,0 ms, au 95e 26,0–26,3 → 26,0–26,4 ms ; processeur inchangé (1,2–1,4 ms au 50e centile). La façade de verre partage le programme des voiles (aucun programme de plus) ; les places se fusionnent en un seul maillage par matière.
- **Contenu** : poser la vitrine prend 8,5 à 10,7 ms une fois (2,8 à 4 ms pour l'étagère), au chargement et à chaque défi réussi ; aucune tâche longue.
- Non mesuré : vitrine ouverte (caméra devant elle, 22 boutons replacés à chaque image), et les téléphones réels.

## Décor de Noël et régulateur de résolution (15/12/2026)

Enquête sur des lenteurs signalées sur le Col des Érables. Banc `tools/perf` sur `origin/main`, Intel UHD 630, Chrome sans fenêtre, **avec le nouveau paramètre `christmas=1`** : le banc ne l'activait pas, alors que l'application le fait du 25 novembre au 6 janvier.

- Le Col coûte comme les autres parcours (183 appels de dessin et 13,7 ms de CPU au 95e centile à 915 × 412 en WebGL2, contre 140 / 14,7 ms pour la Rive et 144 / 12,9 ms pour Montréal). Les gels isolés de 140 à 940 ms tombent à des endroits différents d'un passage à l'autre, sur tous les parcours.
- **Noël** ajoute environ 44 appels de dessin et 235 000 triangles (1920 × 960, WebGL2, qualité haute, Col) : CPU 11,6 → 15,7 ms, 71 → 64 images par seconde ; chargement +1,7 s. À surveiller sur téléphone, non mesuré.
- **Le régulateur de résolution oscillait** (relevé dans les journaux d'un Android : 1,25 → 1 → 1,25… toutes les 5 minutes). Cause : une densité jugée trop lourde n'était interdite que 5 minutes, puis retentée, à chaque fois avec une réallocation des tampons et trois secondes d'images lentes. Désormais l'interdiction double à chaque échec sur la même densité (5 minutes, puis 10, 20… jusqu'à 2 heures). Test de simulation dans `resolution-governor.test.ts` : 12 retours par heure avant, au plus 8 après.
- Pas vérifié : si une partie des lenteurs vient d'un processeur saturé (la résolution n'y change rien), le régulateur baisse sans résultat. La collecte de fluidité (README, « Fluidité de la vue 3D ») dira sur quels appareils.

## Le régulateur retient ce que l'appareil a appris (15/12/2026)

Cas d'une Surface de 2020 : écran à haute densité (200 %), donc la densité de pixels maximale est de 2 en qualité haute. Banc sur l'Intel UHD 630, Col, décor de Noël, 1368 × 912, densité d'écran 2 (`DPR=2`) : à densité fixe, 73 i/s à 1, 58 à 1,5, **28 à 2** (58 images de plus de 50 ms, un gel de 1 s en WebGPU ; 47 i/s et un gel de 1,9 s en WebGL2). La densité est le levier ; le régulateur la trouve, mais à chaque sortie il repartait du maximum et redescendait par quatre paliers (2 → 1,75 → 1,5 → 1,25 → 1), chacun une réallocation des tampons.

- **La mémoire** (`GovernorMemory`, rangée dans `localStorage` sous `mm.resolution` par `resolution-memory.ts`) garde la densité qui a tenu 20 s à l'aise et les densités en échec avec leur interdiction en heure murale. Une sortie **part de la densité qui a tenu**, dans les interdictions en cours ; une mémoire d'un autre écran (densité maximale différente) est ignorée. Aucun plafond n'est posé d'office : la qualité de départ reste la densité de l'écran, et les densités interdites sont retentées quand leur interdiction expire.
- **Remontée en un saut** vers la densité qui a déjà tenu (une réallocation au lieu de quatre), et **à l'arrêt du cycliste** (vitesse < 1 km/h) : elle attend un arrêt au plus 30 s après le calme.
- Mesure (banc, `dyn=1 DPR=2`, trois sorties de 120 s de suite dans le même navigateur) : la première apprend (4 changements, 133 images de plus de 50 ms, gel de 457 ms) ; les deuxième et troisième n'ont aucun changement, 12 et 16 images de plus de 50 ms. Non mesuré : sur Surface réelle, et le retour vers le haut après expiration d'une interdiction.

## Les objets cachés ne coûtent plus (18 décembre 2026)

Relevé `ride_perf`, GP de Montréal, 4 cœurs, Intel gen-9, 1920 × 1024 : 50 ms par image à densité 0,5 comme à 1 : le processeur limite. Reproduit avec `CPU=3 VSYNC=1` et `libre=1` sur le banc. La scène compte 7 400 à 7 500 objets dont 6 800 cachés (4 600 pour le seul décor de Noël), tous recalculés à chaque image. La passe de position (`single-matrix-pass.ts`) ne descend plus dans ce qui est caché : 1,9 → 0,14 ms sur i7-9750H, sans changement à l'image.

- **Tout décor hors de portée se masque par `visible = false`** (de préférence sur un groupe) : il ne coûte alors ni dessin ni position. Qui lit la position d'un objet caché la calcule lui-même (`updateWorldMatrix`).
- Les passages complets du banc variaient de 9 à 35 i/s d'un tour à l'autre ce jour-là : pour un gain de quelques ms, chronométrer la partie seule.

## Décor enregistré en paquets de commandes : écarté (18 décembre 2026)

`BundleGroup` de three.js r186, prototype sur la branche locale `proto-decor-enregistre` (`tools/perf/bundle-zones.ts`), Montréal avec Noël, `CPU=3`, avec et sans alternés dans la même page.

- **Aucun gain.** Zones de 250 m (1 454, ~4 maillages) : 33 → 36 ms de processeur en roulant, 19 → 31 à l'arrêt. Zones de 2 km : 22 → 25 ms (28 → 31 sans Noël). Sur le PC sans ralentissement : 8,3 → 8,2 ms en roulant.
- **Les ombres deviennent fausses** si les passes d'ombre sont enregistrées : la carte garde la lumière du moment de l'enregistrement.
- Un premier essai à l'arrêt donnait 5,1 → 1,3 ms : il enregistrait aussi le relief, la végétation et les ombres (fausses). Ne pas s'y fier.
- Le hors champ n'est trié qu'à l'enregistrement, et tout changement de visibilité oblige à réenregistrer.

## Sans ombres sur un appareil à la peine (18 décembre 2026)

La résolution ne soulage que la puce ; un processeur à la peine reste lent au plancher. `render/core/shadow-relief.ts` retire alors les ombres : au plancher de résolution, plus d'un quart des images d'une minute entière au-delà de 40 ms. Retenu 7 jours (`mm.shadows`), puis réessayé ; jamais remises pendant une sortie. Coupées par `sun.shadow.autoUpdate = false` et `intensity = 0`, sans recompiler (`shadowMap.enabled` ou `castShadow` referaient tous les matériaux). Mesuré (`CPU=3`, Montréal) : 8 à 16 ms de processeur en moins sur 54 à 65. La collecte le dit (`noShadows`).

## L'hiver à Montréal et à Mont-Tremblant (18 décembre 2026)

Neige sur le sol, les arbres, les toits et les rochers (une règle de matériau, `snow-cover.ts`, sans bruit au pixel), lacs gelés et flocons (un seul dessin, `snowfall.ts`, 5 000 en qualité haute). Mesuré sur l'Intel UHD 630, Chrome sans fenêtre, `tools/perf/run-bench.mjs`, 1280 × 800, `from=1500&seconds=30&speed=35&pret`, médiane de trois passages, sans puis avec `hiver` :

| | images/s | 50e centile | 95e | 99e | > 33 ms | appels de dessin | triangles |
|---|---|---|---|---|---|---|---|
| Montréal, été | 56,4 | 18,0 ms | 24,4 ms | 25,0 ms | 1 | 247 | 1,95 M |
| Montréal, hiver | 55,2 | 18,4 ms | 24,4 ms | 25,0 ms | 1 | 247 | 1,96 M |
| Tremblant, été | 56,5 | 18,1 ms | 24,3 ms | 24,9 ms | 3 | 257 | 1,99 M |
| Tremblant, hiver | 56,1 | 18,3 ms | 24,3 ms | 24,9 ms | 3 | 258 | 2,00 M |

La régularité ne bouge pas (95e et 99e centiles identiques) ; +0,3 à 0,4 ms au 50e centile. Hors saison, aucun matériau n'est touché et aucun flocon n'est construit. Non mesuré : téléphones réels.

## Derrière le garage : aucune tranche de plus de 50 ms (22 décembre 2026)

Le monde de la sortie se construit sur le fil principal pendant que le garage est à l'écran. Sur le Pixel 9 : environ 47 s, avec des gels jusqu'à 1,9 s ([détail](audit/2026-12-22/perf-garage-sortie.md)). `Background.run` rend la main toutes les 8 ms, **mais seulement entre deux `yield`** : une étape qui ne cède jamais la main fige la page pour toute sa durée, et sur un téléphone (×4 à ×5 par rapport à l'ordinateur) 50 ms deviennent 200 à 250 ms.

- **Règle** : tout ce que `buildWorldSteps`, `RideView.create` ou `compileRest` déroulent doit tenir en **tranches de 50 ms au plus sur l'ordinateur** (la plus longue vaut aujourd'hui 50 ms). Un constructeur de décor est un générateur (`function*` qui `yield` par route, par lieu ou par rangée), jamais une fonction d'un bloc. Une version synchrone (`drain`) reste pour les tests et les outils.
- **Vérifier** : `$env:WORLD_STEPS='25 christmas winter'; npx vitest run tools/perf/world-steps.test.ts` liste les tranches de 25 ms ou plus ; `node tools/perf/garage-world-load.mjs <url> 100 4` rejoue le chargement derrière le garage avec le processeur ralenti ×4 (`PROFILE=1 LONG=250` nomme le coupable de chaque gel, sur un build non minifié : `npx vite build --minify false`).
- **Les sphères englobantes** (`computeBoundingSphere`) se calculent d'un bloc au premier test de champ : `boundsSteps` (`render/core/precompile.ts`) les prépare par étapes avant `compileAsync`. Un nouvel objet qui entre dans la scène après la préparation n'a pas ce problème (un seul calcul à la fois).
- **`nearestRoad`** ne teste plus que les segments à portée de la case (×2,5, mêmes résultats au bit près : `world-layout-golden.test.ts`). Toute future accélération de `WorldLayout` passe par cette empreinte et par `tools/perf/world-bench.ts`.
- Piège de mesure : `tools/audit/serve.mjs` garde le contenu compressé en mémoire, par chemin ; le relancer après chaque build.
- **La tâche de 0,6 s entre `ride:prime` et `ride:compile`** : six gros maillages jamais écartés du champ (`frustumCulled = false`, 17 000 à 238 000 sommets) dont `compileAsync` calculait la sphère d'un bloc. `boundsSteps` les prépare aussi, par étapes : la plus longue tâche de cette phase passe de 588 à 197 ms (×4).

- **Le premier rendu complet (`ride:warm`)** : `compileAsync` ne prépare pas les ombres ; la première passe d'ombre construisait d'un bloc les programmes de tous les maillages qui projettent (≈ 135) : 412 ms de rendu (×4), 590 à 660 ms de tâche avec ce qui l'entoure. `renderShadowsInChunks` dessinait d'abord sans ombre portée, puis rendait leur ombre aux maillages 25 par 25 (remplacé ensuite, voir plus bas). Plus longue tâche de la phase : ≈ 600 → 245 ms (×4, deux relevés), plus aucune tâche de plus de 350 ms après le garage. Le total ne baisse pas (six rendus de plus, 6 ms chacun sur ordinateur). **Piège** : ne jamais basculer `castShadow` sur la lumière : le soleil sans ombre change les programmes de tout le monde, le premier rendu a pris 4,7 s au lieu de 0,15 s dans l'essai.
- **Le premier rendu, objet par objet (22/12, suite)** : le rendu « sans ombre » de départ (≈ 150 ms ×4) était le coût de création du rendu et des liaisons de chacun des ≈ 390 objets, pas des ombres. `renderInChunks` (`render/core/first-render.ts`, remplace `renderShadowsInChunks`) dessine d'abord une scène vide, puis 24 objets à la fois, **eux seuls** (les précédents sont masqués : une passe ne repaie pas les anciens), avec une pause entre deux passes ; lumières et groupes jamais touchés. La plus longue passe passe de ≈ 250–410 ms à 78 ms (×4, 18 passes, 531 ms en tout contre ≈ 410) ; la tâche qui suivait le repère `ride:warm` (210 ms) est maintenant l'ouverture de la porte du garage (`garage-kit` `draw`, `drawDeparture`), un autre sujet. Pendant la préparation (`RideView.warming`), `frame()` ne dessine rien : des objets sont masqués, une image ne doit pas les montrer. Un premier essai qui masquait seulement chaque lot d'ombres, sans masquer les précédents, coûtait 748 ms en tout (chaque passe repayait la scène).

- **Les tranches de 300 ms (×4) du bord de route et du décor de Noël** : une boucle sur une grande route ne rendait la main qu'à la fin de la route. Elles le font maintenant en chemin : piquets et blocs de parapet (`roadside.ts`), places de Noël essayées (`christmas-layout.ts`, 24 à la fois), une case de décor à la fois (`christmas.ts`), immeubles de la ville examinés 40 par 40 (`city-buildings.ts`), tri des triangles du relief lointain (`groupByRockSteps`), normales du vélodrome, adoption du mobilier proche. Résultats identiques (tests de la mise en place, empreintes du monde). Sur ordinateur, la plus longue tranche de la construction passe de 54 ms (un relevé à 63) à 35 ms ; à ×4, la plus longue tâche après le garage de 337–523 ms à 266 ms, et les tâches de plus de 200 ms de 8–11 à 5.

- **Les guirlandes de Noël** (`treeLights`, `roadArch`, 24 à 30 ms sur ordinateur) : `firRopeSteps` et `fairyBulbsSteps` (`fairy-lights.ts`) fabriquent 16 rameaux ou ampoules par tranche, la version d'un bloc (`firRope`, `fairyBulbs`, utilisée par la porte d'arrivée) en est le `drain` ; mêmes géométries (test sur les attributs). Les tranches de Noël ont disparu du relevé Node ; à ×4, la plus longue tâche de la phase `layout → world` passe de 255 à 241 ms.

- **Le ruban des routes du ciel** (`sky-road.ts`, 22 à 25 ms par route sur ordinateur) : `ribbonGeometry` rend la main tous les 8 pas (32 m de route). Le ruban est identique sommet pour sommet (empreintes dans `sky-road.test.ts`, relevées avant la découpe) ; ses tranches ont disparu du relevé Node.

- **La fête du vélodrome** (`velodrome-fete.ts`, 17 à 27 ms par section sur ordinateur) : une pause par rangée de gradins, par virage (40 places), par 16 rangs de pavés et 256 pavés posés, par 4 barrières, par 3 ballons, et entre chaque maillage de l'assemblage. Le tirage au hasard garde son ordre : mêmes objets, sommet pour sommet (empreintes de chaque maillage dans `velodrome-fete.test.ts`, relevées avant la découpe : 111 pauses avant, plus de 131 après).

- **Les premières tranches (« premier calcul de `WorldLayout` »)** : l'attribution des relevés précédents était fausse. `WorldLayout.build` est déjà fin (523 tranches, la plus longue 16 ms : le constructeur) ; les tranches de 28 à 34 ms du début du relevé étaient la cuisson du bruit (`bakeNoise`, `noise-texture.ts`) : 32 rangées par étape (9 ms, et 15 à 29 ms les premières fois, avant que le moteur n'optimise le calcul). Désormais 8 rangées du plan et 2 tranches du cube par étape. `tools/perf/world-steps.test.ts` chronomètre aussi `WorldLayout.build`. À ×4, tâches de plus de 200 ms 4 → 3, cumul des tâches longues 9,2 → 8,0 s, plus longue tâche 266 → 244 ms.

- **L'adoption du mobilier proche** (`NearField.adopt`, 24 ms sur ordinateur) : `adoptSteps` et `splitByCellSteps` rangent les instances par case 1 024 à la fois (une clé en chaîne chacune) et rendent la main entre les maillages et les cases ; `adopt` et `splitByCell` en sont le `drain`. Mêmes cases, mêmes objets suivis (tests comparant les deux versions). À ×4, la plus longue tâche de `layout → world` passe de 219 à 127 ms, les tâches de plus de 200 ms de 3 à 1.

- **L'ouverture de la porte du garage** (tâche de ≈ 195 ms ×4 juste après `ride:warm`) : elle se coupait en 94 ms de mise en page forcée (`getBoundingClientRect` du canevas du garage, lu dans `GarageView.doorOpening()` juste après `RideUnderlayView.show()`) et 67 ms de rendu du départ. Le détail de la lecture forcée : 23 ms de recalcul de style et **69 ms de mise en page**, celle de toute la Sortie (interface, menus, voile de préparation), affichée en `visibility: hidden` alors que seul son canevas se voit. `home.css` met maintenant en `display: none` tout sauf `#view` tant que `.ride-underlay` est posée : la mise en page tombe à 1 ms, la tâche à ≈ 90 ms ×4. Elle se paie au passage (`ride-arriving`), quand la Sortie s'affiche pour de bon ; non mesuré (le relevé s'arrête à la porte). Reste 20 ms de recalcul de style (le sélecteur `body:has(.ride-underlay)`) et le rendu du départ. **Ce rendu n'est pas un premier rendu coûteux** : en dessinant la même image cinq fois de suite derrière la porte (×4), on relève 106 (la première), 70, 69, 101 et 36 ms, soit le coût ordinaire d'une image de la scène (≈ 250 appels de dessin), plus une trentaine de ms à la première (le canevas passe à 1:1). Il n'y a rien à découper : le réduire, c'est réduire les appels de dessin.

- **Les tranches de 15 ms et plus de la construction du monde : 28–35 → 10–18** (22/12, même banc, trois passages alternés ; la plus longue 30–35 → 25–27 ms, cumul de ces tranches 560–660 → 190–340 ms, durée totale inchangée ≈ 4,7 s). Les coupables, trouvés en étiquetant chaque pause : le **sol du vélodrome** (`softenNormalsSteps` : 1 024 sommets par tranche à 16–30 µs chacun, ramenés à 256 ; clés des sommets 2 048 → 512) et ses **bandes de piste** (un millier de rangées de points chacune, 30 ms d'un bloc : une pause entre deux), la **clôture** (`buildFenceSteps`, 21 ms d'un bloc, une pause tous les 512 piquets), les **lieux** (une pause entre le tirage des places et la fusion du maillage du village) et les **glissières** du bord de route (500 pas par tranche, 16–21 ms, ramenés à 150). Reste : des tranches de 12 à 25 ms sur ordinateur (≈ 50 à 100 ms ×4) : fin du tri du relief lointain (`groupByRockSteps`, 25 ms après la dernière pause), murs de bord de route Tremblant, normales du vélodrome ; les appels de dessin (≈ 205 par image, derrière la porte comme en roulant ; voir « Ce qui reste des 231 appels », le relief lointain y est déjà réduit à une dizaine).
- **La plus longue tranche de la construction du monde : 45 → 34 ms** (22/12, `tools/perf/world-steps.test.ts`, Col, Noël, quatre passages alternés avant/après : 46, 51, 45, 44 → 37, 31, 28, 44 ms ; la construction dure autant, ≈ 4,7 s). Trois coupables, chacun une tranche d'un bloc : (1) **`mergeSharedMaterial`**, ajouté par #240 sans pause, réunissait la chaussée et ses bas-côtés (plus de 400 000 sommets) en 39 ms : `mergeSharedMaterialSteps` copie par morceaux de 200 000 éléments, une pause entre chacun ; (2) la fin du **relief lointain** (`gridMeshSteps`) : les parois (`wallVertices`, 16 ms) se jugent maintenant par rangées (`wallVerticesSteps`), l'index s'écrit dans un tampon à sa taille exacte (8 → ~2 ms, plus de tableau de 430 000 nombres), la sphère englobante se calcule sur le tableau brut (12 → 1 ms ; mêmes centre et rayon que `computeBoundingSphere`, vérifié par un test) ; (3) `groupByRockSteps` range ses triangles dans deux tampons d'index plutôt que dans deux tableaux de nombres. Il reste, sur ordinateur, des tranches de 20 à 30 ms : places du vélodrome (`buildPlaces`), bord de route (`buildRoadside`, une rafale à 4 s), mur de pierre, clôture (`buildFence`, 20 ms d'un bloc). Mesuré avec un autre programme chargeant le GPU de la machine : les durées de tranche sont du processeur seul, mais un écart d'une dizaine de ms entre deux passages est du bruit.
- **La plus longue tranche du plan du monde (`WorldLayout.build`) : 27–30 → 14–25 ms** (22/12, `world-steps.test.ts`, quatre passages alternés : 28, 27, 27, 30 → 14, 18, 18, 25 ms). `SupportPoints` (les points de route qui soutiennent le relief de fond) se construisait d'un bloc : 16 ms, dont l'essentiel à allouer un paquet par case de 256 m de la grille, alors que celle-ci couvre tout le réseau, régions lointaines comprises, et que la plupart des cases n'ont aucun point. Un seul paquet vide, partagé, sert à toutes (`scan` et `queryNearest` les passent sans le lire) ; la construction se fait en plus par étapes (`SupportPoints.build`). Plan identique (tests de la mise en place et empreintes).
Reste : des tranches de 12 à 25 ms sur ordinateur (≈ 50 à 100 ms ×4) : fin du tri du relief lointain (`groupByRockSteps`, 25 ms après la dernière pause), murs de bord de route Tremblant, normales du vélodrome ; les appels de dessin (≈ 205 par image, derrière la porte comme en roulant ; voir « Ce qui reste des 231 appels », le relief lointain y est déjà réduit à une dizaine).

## Le régulateur ne baisse plus la netteté quand le processeur limite (22 décembre 2026)

Relevé du Pixel 9 (19/12) : images/s = 1000 / temps de calcul par image, quelle que soit la densité ; la netteté changeait pourtant 15 fois en 10 minutes entre 1 et 1,5. Baisser la densité n'allège que la puce graphique.

- **Règle** (`ResolutionGovernor`) : à la première baisse d'une série (hors lancement), on retient la durée moyenne des images. Arrivé au plancher et toujours lent, si la moyenne n'a pas gagné un dixième, ce n'est pas la puce graphique qui limite : la densité d'avant revient d'un saut, sans interdiction ni mémoire d'échec, et l'on ne rebaisse plus pendant cette sortie (`startAt` réessaie). Coût sur un appareil limité par le processeur : deux réallocations des tampons et une dizaine de secondes plus floues, une seule fois, au lieu d'une oscillation sans fin.
- **Ombres** : `ShadowRelief` compte maintenant `governor.limited` (plancher **ou** processeur en cause, et **jamais pendant le lancement**, 30 s où le décor se prépare et où toute machine est lente). Avant, des images de préparation au plancher pouvaient suffire à retirer les ombres pour 7 jours (hypothèse du relevé du 19/12, non confirmée sur l'appareil). Une fois les ombres retirées, le régulateur repart à neuf (le processeur est à rejuger).
- **Tests** : simulations de durées en fonction de la densité dans `resolution-governor.test.ts` (appareil limité par le processeur, par les pixels, à seuil, lancement). Les anciens tests dont les images restaient lentes à toute densité décrivaient justement le comportement corrigé : ils suivent désormais la densité (`runGpu`).
- **Pas vérifié sur appareil** : la décision ne s'appuie que sur la moyenne des images ; sur le Pixel 9, un relevé de 10 minutes dira si les 15 changements disparaissent et si les ombres restent.

## Un grand ciel calculé au pixel se dessine après le monde (23 décembre 2026)

La voûte des cabines (`render/world/cabins/cosmic-sky.ts`), calculée au pixel sur tout l'écran et dessinée en premier, coûtait jusqu'à 40 % de durée d'image en rendu logiciel : on la payait aussi sous le relief. Règle : tout ciel ou fond plein écran qui calcule quelque chose au pixel est dessiné **après** le monde, repoussé au fond de l'image (`vertexNode`, profondeur presque 1), et le ciel qu'il recouvre est masqué. Chiffres : [audit du 23 décembre](audit/2026-12-23/perf-cabines.md). Non mesuré sur appareil réel.

## Ce qui n'est montré qu'à proximité doit être caché avant la préparation (23 décembre 2026)

`compileAsync` prépare tout ce qui est visible et dans le champ à l'instant de l'appel. Un objet que `update` cache quand il est loin est encore visible à ce moment-là, puisque `update` n'a pas tourné : les cabines du monde entier se préparaient avant la première image. Régler leur visibilité d'abord (`World.placeCabins`). Chiffres : [audit du 23 décembre](audit/2026-12-23/perf-cabines.md).

## Avant de livrer un nouvel itinéraire

- [ ] Mesuré à l'arrêt à plusieurs endroits et en roulant, à côté du Col, dans les deux sens de la caméra.
- [ ] Les autres itinéraires remesurés : le réseau a grandi.
- [ ] Tout maillage couvrant le réseau a son rang de dessin ; tout décor fixe passe par `NearField`.
- [ ] Aucun bruit calculé au pixel sur une grande surface.
- [ ] Gels comptés avec `VSYNC=1`, et `blockingPipelines` relu : ce qui y figure après les premières secondes n'a pas été préparé.
- [ ] Résultats ajoutés au tableau d'état ci-dessus.

## Porte sur le monde : garage et route dessinés ensemble (8/12/2026)

Mesure jetable `?mesure-porte` (plan `docs/superpowers/plans/2026-12-08-porte-sur-le-monde.md`, tâche 1), Pixel 9 en paysage (857 × 411, ×2,625), départ des Érables, garage forcé à chaque image :

| Temps | Moyenne | 95e centile | Images > 50 ms |
|---|---|---|---|
| A route seule (×1,5, gouverneur) | 36,6 ms (27 i/s) | 49,9 ms | 3 / 281 |
| B deux scènes | 38,7 ms (26 i/s) | 50,8 ms | 25 / 386 |
| C deux scènes, route 1:1 | 35,7 ms (28 i/s) | 49,9 ms | 7 / 419 |
| D deux scènes, tout 1:1 | 34,9 ms (29 i/s) | 49,8 ms | 0 / 429 |

Le garage ne coûte qu'environ 2 ms ; c'est la route qui fixe la cadence du téléphone. Retenu : pendant un départ, les deux scènes en 1:1 ; la sonde compare la part d'images > 50 ms, pas une moyenne absolue. iPhone 13, iPad : non mesurés, la sonde en direct décide.

## La résolution qui ne remontait plus (18 décembre 2026)

Relevé `ride_perf`, GP de Montréal, Intel UHD 630, 1868 × 922 : densité 1 → 0,5 dans les 200 premiers mètres (95e centile à 66,7 ms), puis 33,3 ms au 50e comme au 95e centile, **toujours à 0,5**. Le régulateur n'est interrogé qu'à 30 images par seconde (cadence régulière) et ne remontait que sous 22 ms : impossible. Le seuil « à l'aise » est passé à 35 ms (chaque image à l'heure). La pleine densité revient après l'interdiction de 5 minutes ; à 30 réguliers rien ne mesure la marge restante, une remontée de trop coûte quelques secondes lentes et double l'interdiction.

Les 30 images par seconde duraient alors jusqu'au rechargement de la page (voir plus bas : ce n'est plus le cas). Restent à regarder : les images lentes des 200 premiers mètres de Montréal ; un appareil de 4 cœurs qui reste à 20 i/s à densité 0,5 sur tout le circuit (même relevé).

## La netteté revient dès que 30 sont tenus (18 décembre 2026)

Relevé `ride_perf`, GP de Montréal, Intel gen-9, 1868 × 922, après la correction ci-dessus : 67 ms au 95e centile sur les 200 premiers mètres, netteté 1 → 0,5, puis 33 ms tout du long, sans remontée dans les 5 minutes. La demande : la qualité commence à revenir dès que les 30 images par seconde sont tenues. Les 30 réguliers, eux, restent.

- **Attentes courtes** : 5 s à l'aise (au lieu de 20), sans attendre un arrêt ; densité abandonnée interdite 30 s, puis 1, 2, 4, 8, 16 min (au lieu de 5 min à 2 h).
- **Lancement** (30 s, au départ et après le départ du garage) : la densité baisse toujours, mais sans interdiction, et revient d'un saut.
- **La netteté remonte aussi à 60** (elle n'y était jamais consultée : après le départ du garage, un écran dense restait à 1:1).
- Une densité tenue 2 minutes efface ses échecs. La mémoire d'avant est oubliée (`mm.resolution2`).
- Le relevé dit la part du temps à 30 (`halvedShare`), le journal le passage (`cadence 3D : …`).

Coût accepté : un appareil qui ne tient vraiment pas une densité la retente (quelques secondes plus lentes à chaque fois), souvent au début puis toutes les 16 min. Non mesuré sur appareil réel.

**Mieux encore, ne pas le calculer au pixel.** Ce qui varie lentement (dégradé, nébuleuses, Voie lactée) se calcule aux sommets d'une voûte assez fine (`varying`) ; les détails ponctuels (étoiles) sont des points en un seul appel. La voûte des cabines est passée ainsi d'environ 220 à 35 ms par image en rendu logiciel, plein écran. Pour isoler une pièce, la mesurer seule à l'écran : la masquer dans la scène complète noie son coût dans le bruit.

## Ombre du cycliste nette (23 décembre 2026)

La première cascade de `SunLight` allait jusqu'à 22 m : sur un téléphone en paysage, un texel valait 6,4 cm au sol (2,5 cm sur ordinateur) et l'ombre du vélo n'était qu'une tache, quelle que soit la cadence. `render/core/near-shadow.ts` l'arrête à 12 m : 3,4 cm (1,4 cm), mêmes cartes d'ombre, appels de dessin inchangés (149 → 148, banc WebGL2 logiciel, 915 × 412). **En contrepartie**, entre 12 et 22 m les ombres passent par la seconde cascade (22 cm sur téléphone, 9 cm sur ordinateur). Un rayon de filtre plus grand (2 ou 3) a été essayé : grain visible, laissé à 1. Images par seconde non mesurées sur appareil.

## Ombres en deux paliers (23 décembre 2026)

`ShadowRelief` gagne un palier avant le retrait. **Allégées** après quinze secondes (hors lancement, cadence déjà à 30) dont plus d'un quart des images au-delà de 40 ms, quelle que soit la résolution : les autres coureurs ne projettent plus d'ombre (`OthersLayer.setShadows`) et la carte d'ombre est divisée par deux (l'ombre du cycliste redevient douce : 6,8 cm par texel sur téléphone). **Retirées** ensuite comme avant (une minute au plancher de résolution). Pas de retour en arrière pendant une sortie ; l'allègement n'est pas retenu d'un lancement à l'autre.

## Le sol des abords du départ, précalculé par course (26 décembre 2026)

Après le monde précalculé, le plus gros poste restant au lancement d'un Pixel 9 était le sol proche du départ : `terrain.primeSteps` construit une trentaine de morceaux de 128 m (13 à 28 en maille fine de 4 m) avant la première image, soit 4,7 s sur 24 à froid. Chaque sommet appelle `groundColor` (bruits, route la plus proche, lac, ville) et `meadowBase`, et lit le relief neuf fois.

Le départ d'une course est toujours le même : `npm run bake` écrit donc, par course, un fichier `start-<course>-<clé>.bin` (`baked-start-terrain.ts`) avec, pour chaque morceau construit par `primeSteps(x, z, NEAR_TERRAIN_M)`, les hauteurs, les talus et la peinture par sommet (couleur de près et de loin, part de pré, roche, grand modelé, part de ville). Les normales, les parois, l'index et la jupe se recalculent : ils sont rapides. La neige en ville (`snowBed`) lit la part de ville et l'écart à la route, qui sont dans la peinture : le fichier vaut donc pour les trois saisons. `RideView.create` le charge en même temps que le monde de la saison, seulement pour la course lancée ; sans fichier, ou pour un morceau qu'il n'a pas (un départ ailleurs, un morceau en maille différente), le calcul reprend comme avant. `Terrain.useSamples` rend chaque échantillon une seule fois.

Tailles (gzip) : Col et Rive 904 Kio, Arc-en-ciel 762, Alpe d'Huez 702, Montréal 701, Vélodrome et Stade 493, Tremblant 471. Seul celui de la course lancée se télécharge.

Un test (`baked-start-terrain.test.ts`) compare, octet pour octet, tous les attributs de chaque morceau relu avec ceux du calcul, en été et en hiver.

Mesure sur le Pixel 9 réel (paysage vérifié, builds de production, Col, Noël et hiver, 12 passes ABBA sans pause, la chaleur incluse : 34,5 → 37,9 °C, grand cœur de 3,0 à 1,9 GHz), médiane de 6 :

| | avant | après |
|---|---|---|
| construction du sol proche (`prime`) | 6,3 s | 1,4 s |
| première image | 36,2 s | 31,0 s (−14 %) |

À froid (premières passes, 34,5 à 35,6 °C) : première image 26,4 s → 23,5 s, `prime` 4,4 s → 1,0 s. Le monde, les shaders et les tâches longues ne bougent pas. Ce qu'il reste de `prime` est la jointure des morceaux, les parois et le décor proche (`decor.primeSteps`).

## Les rues de Montréal et le décor de Noël en tranches (25 décembre 2026)

Suite de la régression du 24 décembre ci-dessus. En décembre l'application tourne avec **Noël et l'hiver** : le banc de la sortie doit s'y mettre (`christmas&hiver` dans la requête), sinon il rate les plus gros blocs. `WORLD_STEPS='30 christmas winter'`, Node, ordinateur, tranches de plus de 30 ms de `buildWorldSteps` :

| Tranche | Avant | Après |
|---|---|---|
| `buildCityStreets`, un tronçon d'hiver (voitures, mobilier, bancs de neige) | 330 · 155 · 132 · 118 · 51 · 50 ms | ≤ 9 ms |
| Décor de Noël filtré contre les rues transversales (`inCrossStreet`) puis contre la fête du jour de course | 83 + 22 ms d'un bloc | ≤ 10 ms |
| Sol des rues transversales (`buildRoad`) | 63 ms | ≈ 30 ms (deux maillages, une tranche chacun) |
| **Plus longue tranche du monde** (avec la PR des ruelles) | **1 344 ms** | **34 à 52 ms** |

- `streetItemsSteps` et `winterItemsSteps` : un `yield` tous les 4 emplacements ; le filtre des coins et la pose des instances de chaque sorte : tous les 64 objets. Résultat **identique** (empreinte de toutes les matrices d'instances, avec et sans hiver, dans `city-streets.test.ts`).
- `inCrossStreet` rejette d'abord par la boîte de la rue (mise en cache par rue) : 38 rues × chaque segment pour chaque objet de Noël coûtait 83 ms. Équivalence avec le calcul complet vérifiée par test.
- Le jour de course : la boîte des cercles avant le test de chaque arbre.
- **Reste, non traité** : le monde coûte ≈ 0,9 s de plus qu'au 23/12 (3,1 → 4,0 s sans Noël, Node) parce que Montréal et Mont-Tremblant se construisent même quand on roule ailleurs (`buildCityStreets` ≈ 280 ms, `buildTremblantLife` ≈ 250, `buildCityBuildings` +110, `christmasLayoutSteps` +100). Ne construire une région que si le parcours s'en approche est la piste suivante ; pas fait ici.

## Où va le lancement, et ce que rapporterait un monde précalculé (25 décembre 2026)

Mesure du lancement à chaud (repères `ride:*`, relevés par `ride-bench` dans `marks`), Col des Érables, Noël + hiver, Vite (non minifié), Chrome sans fenêtre, Intel UHD 630. « Téléphone » = processeur ralenti ×4 (`CPU=4`), qualité basse, 915 × 412 : **un substitut, aucun Pixel 9 n'était branché** ; le ×4 reproduit les gels du Pixel (voir `perf-garage-sortie`) mais pas sa vitesse exacte.

| Étape | Ordinateur | Téléphone (×4) |
|---|---|---|
| Moteur 3D et plan (`ride:renderer`) | 1,5 s | 4,2 s |
| **Génération du monde** (`ride:renderer` → `ride:world`) | **3,9 s** (61 % de ce qui suit) | **24–26 s** |
| Abords du départ (`prime`) | 0,5 s | 2,7 s |
| **Compilation des shaders** | **1,9 s** | **14–15 s** |
| Première image | 7,9 s | 47 s |

- Le monde est entièrement calculé à chaque lancement : les maillages instanciés (immeubles, mobilier, décor de Noël, village de Tremblant), les rubans de route et de relief, les textures du sol. Rien n'est précalculé, tout tourne sur le fil principal, par tranches.
- La compilation des shaders est le second poste (30 %). Le précalcul ne la touche pas : Chrome garde les pipelines d'un lancement à l'autre (à froid, 8 à 16 s ; à chaud, 2 s), le premier lancement après une mise à jour paie donc le prix fort.
- **Prototype** (`baked-instances.ts`, `baked-city.ts`) : les immeubles et les objets des rues de Montréal (48 591 instances en Noël + hiver) s'écrivent une fois puis se relisent comme des tampons. **Relecture identique bit à bit** (matrices et couleurs de chaque instance). Fichiers : 3,3 Mio + 0,4 Mio bruts, **390 Kio en brotli**. Gain sur la génération du monde seule :

| | Construit | Relu | Gain |
|---|---|---|---|
| Node, à froid, Noël + hiver | 4 230 ms | 3 460 ms | −770 ms (−18 %) |
| Node, à froid, sans saison | 3 190 ms | 2 950 ms | −240 ms (−8 %) |
| Node, à chaud, Noël + hiver | 3 270 ms | 2 410 ms | −865 ms (−26 %) |
| Navigateur, ordinateur, génération du monde | 4 090 ms | 3 550 ms | −540 ms (−13 %) |
| Navigateur, téléphone ×4, génération du monde | 24,5 s | 19,9 s | −4,6 s (−19 %) |

- **Ce que cela laisse espérer** : ces deux familles pèsent ≈ 25 % de la génération. Les autres (village de Tremblant, bords de route, décor de Noël : mêmes maillages instanciés ; rubans de route, relief, eau, montagnes : tampons de géométrie ; textures du sol : 0,5 s) sont du même genre. En précalculant tout, on gagnerait **environ 80 % de la génération, soit ≈ 40 % du lancement** (≈ 3 s sur ordinateur, ≈ 19 s sur téléphone ×4). La compilation des shaders reste.
- **Coûts** : une variante par saison (hiver, Noël) donc 3 à 4 jeux de fichiers par région ; un test de péremption (reconstruire et comparer au fichier versionné) ; un téléchargement de quelques centaines de Kio par région, une fois. Le prototype est maintenant branché, voir la section suivante.

## Le monde précalculé au build : Montréal et Tremblant (25 décembre 2026)

Le prototype ci-dessus est devenu l'infrastructure de l'application. Ce qui est précalculé aujourd'hui : **les immeubles et les rues de Montréal, et la vie du village de Tremblant** (`LifeSpot`). Le reste du monde se calcule comme avant.

- **Où ça se fabrique** : `npm run build` appelle `npm run bake` (`tools/bake/`, ≈ 20 s) avant `vite build`. Pour chaque variante de saison (`plain-plain`, `winter-plain`, `winter-xmas` ; `plain-xmas` n'existe pas dans l'application et se calcule), il construit le monde avec `capture`, regroupe les tampons (`baked-world.ts`, format `BKW1`), compresse en gzip et écrit `src/assets/baked/<variante>-<clé>.bin` (ignoré par git). Poids : 554 Ko, 663 Ko et 631 Ko.
- **La clé** (`__BAKE_KEY__`, `vite.config.ts`) est un hachage du code de `src/render`, `src/domain`, `src/shared` (tests exclus) et de la version de three. Le nom du fichier la contient : un fichier ne peut donc jamais être relu par un code qui ne l'a pas produit, et un changement de code l'invalide tout seul. Pas de test de péremption à tenir.
- **Au lancement** (`RideView.create`) : le fichier de la variante demandée se télécharge en parallèle du relief (`fetch` + `DecompressionStream`), puis `buildWorldSteps` relit les tampons au lieu de recalculer. **Au moindre échec** (serveur de développement, build sans bake, réseau, fichier absent) : `loadBakedWorld` rend `{}` et le monde se calcule, comme avant. Rien n'est jamais bloquant.
- **Identité** : `baked-world.test.ts` reconstruit chaque famille depuis les tampons (hiver + Noël) et la compare bit à bit à la version calculée : matrices, couleurs, emprises, façades, clairières de Tremblant.

Mesure (navigateur, Col des Érables, Noël + hiver, mode développement, 4 passages, `&nobaked` pour la référence) :

| | Calculé | Précalculé | Écart |
|---|---|---|---|
| Ordinateur, génération du monde | 4 080 ms | 3 017 ms | −26 % |
| Ordinateur, première image | 10,8 s | 9,7 s | −1,1 s (−10 %) |
| Téléphone ×4, génération du monde | 26,9 s | 18,9 s | −30 % |
| Téléphone ×4, tâches longues | 6,6 s | 5,5 s | −17 % |
| Téléphone ×4, première image | 50,4 s | 40,1 s | −10,3 s (−20 %) |
| Téléphone ×4, compilation des shaders | 14,1 s | 13,7 s | inchangée |

Substitut de téléphone, aucun Pixel 9 mesuré. Les tâches longues de l'ordinateur ne bougent pas (368 → 356 ms) : elles étaient déjà réglées par les tranches des PR précédentes.

**Reste à précalculer**, par poids décroissant : bords de route (≈ 90 ms), vrais bâtiments et sites de Tremblant, domaine skiable, plan et décor de Noël, puis les tampons de géométrie (rubans de route, relief, eau, montagnes) et les textures d'usure du sol (0,5 s). Chaque famille s'ajoute dans `BakedWorld` et dans un test d'identité ; l'infrastructure ne change plus. **Limite connue** : les builds de Cloudflare Workers Builds qui n'exécuteraient pas `npm run build` serviraient sans fichiers précalculés (le repli joue, aucune erreur).

## Les bords de route et la chaussée d'en face de Tremblant précalculés (25 décembre 2026)

Deux familles de plus dans `BakedWorld` (`roadside`, `tremblantRoadside`), sans toucher à l'infrastructure ci-dessus. Mesuré d'abord, par morceau de `buildWorldSteps` (Node, à chaud, Col des Érables) :

| Morceau | Coût | Décision |
|---|---|---|
| `buildRoadside` (piquets, bornes, parapets, glissières, poteaux, lampadaires, panneaux) | **223 à 310 ms** : mobilier des tronçons 170, parapets 50 à 80, panneaux de pente 15 à 30, piquets 5 | précalculé : 28 400 instances |
| `buildTremblantRoadside` | 83 à 104 ms, dont **72 à 79** pour les deux rubans de la chaussée d'en face de la 117 (un `groundY` par sommet) | précalculé : les deux rubans |
| Domaine skiable | 16 à 21 ms | laissé : trop petit pour le poids du fichier |
| Vraies maisons de Tremblant | 17 à 30 ms | laissé |
| Vrais sites (églises, croix) | 5 à 12 ms | laissé |
| Ponts | 1 à 2 ms | laissé |

- **Bords de route** : `RoadsideLots` (`roadside-lots.ts`) fabrique chaque lot d'instances (piquets, bornes, blocs de parapet, poteaux et lisses de glissière, poteaux de bois, lampadaires). Relu, un lot reçoit ses matrices et ses couleurs du fichier et les boucles qui calculent leur place ne tournent pas (`replaying`). Les panneaux de pente, les mâts et les panneaux verts, peu nombreux, se calculent toujours. Le calcul du bord de route passe de 223 – 310 ms à **17 – 20 ms**.
- **Tremblant** : `baked-ribbons.ts` écrit les sommets, les normales et les indices des deux rubans (asphalte, lignes de rive) ; relus, ils évitent les 72 – 79 ms de relief cherché sommet par sommet. Les pylônes, panneaux, tranchées de roc et cônes (15 ms en tout) se calculent.
- **Identité** : `baked-world.test.ts` compare bit à bit chaque lot de bord de route (matrices et couleurs), les sommets, normales et indices des rubans, et le nombre d'objets de tout le monde.
- **Format** : les matrices et les couleurs de chaque maillage sont triées par plan d'octets (`BKI2`) avant le gzip : −9 % de poids, sans perte.
- **Poids** : le bord de route ajoute ≈ 1 Mo : 1,59 Mo (sans saison), 1,66 Mo (hiver) et 1,65 Mo (hiver et Noël) en gzip, contre 0,55 à 0,66 Mo. Le fichier se charge en parallèle du relief et du moteur 3D et se garde en cache. Le bord de route ne dépend pas de la saison : il est écrit dans chaque variante, à ≈ 1 Mo chacune.

Mesure (navigateur, Col, Noël + hiver, mode développement, 4 passages) :

| | Calculé | Précalculé | Écart |
|---|---|---|---|
| Ordinateur, génération du monde | 4 058 ms | 2 747 ms | −32 % |
| Ordinateur, première image | 10,5 s | 9,3 s | −1,2 s |
| Téléphone ×4, génération du monde | 24,5 s | 17,0 s | −31 % |
| Téléphone ×4, tâches longues | 6,0 s | 5,3 s | −13 % |
| Téléphone ×4, première image | 46,1 s | 38,4 s | −17 % |

Les chiffres de la section précédente ont été pris un autre jour, sur un processeur dans un autre état : comparer `calculé` à `précalculé` à l'intérieur de chaque tableau, pas d'un tableau à l'autre. Téléphone = ×4, aucun Pixel 9 mesuré. **Reste** : décor de Noël, tampons de géométrie (rubans de route, relief, eau, montagnes), textures d'usure du sol (0,5 s) ; les shaders (14 s sur ×4) restent le premier poste.

## Le décor de Noël précalculé (26 décembre 2026)

Une famille de plus (`christmas` dans `BakedWorld`), seulement dans la variante `winter-xmas` : `christmasLayoutSteps` (67 à 110 ms) puis les deux tris qui écartent les rues transversales et la fête du jour de course. On écrit **le résultat des tris** : 2 445 sapins, 4 465 sucres d'orge, 628 bonshommes de neige, 974 cadeaux et 943 guirlandes (`baked-christmas.ts`, f64 tels que calculés, plans d'octets avant le gzip) ; relus, ni le calcul des places ni les tris ne tournent.

- **Laissé tel quel** : `buildChristmas` (82 ms au total) : les formes (sapin, guirlandes) et les matrices par case se répartissent en onze morceaux de 1 à 27 ms, sans gros poste ; écrire ses 10 000 matrices coûterait plus de poids que de temps.
- **Poids** : le fichier `winter-xmas` passe de 1,65 à 1,97 Mo (+ 314 Ko) ; les deux autres variantes ne changent pas.
- **Identité** : `baked-world.test.ts` relit le décor tel quel (`toEqual`) et compare, dans l'ordre, **tous** les maillages instanciés du monde (matrices, nombre) entre le calcul et le fichier, décor de Noël compris : plus de 60 000 instances.

Mesure (navigateur, Col, Noël + hiver, mode développement, 4 passages) :

| | Calculé | Précalculé | Écart |
|---|---|---|---|
| Ordinateur, génération du monde | 4 087 ms | 2 550 ms | −38 % |
| Ordinateur, première image | 10,6 s | 8,8 s | −1,8 s |
| Téléphone ×4, génération du monde | 25,4 s | 16,2 s | −36 % |
| Téléphone ×4, tâches longues | 6,2 s | 5,3 s | −15 % |
| Téléphone ×4, première image | 48,0 s | 37,9 s | −21 % |

Comme plus haut : comparer `calculé` à `précalculé` dans un même tableau. Aucun Pixel 9 mesuré. **Reste** : les tampons de géométrie (rubans de route, relief, eau, montagnes), les textures d'usure du sol (0,5 s) et le dessin du décor de Noël (82 ms) ; les shaders (14 s sur ×4) restent le premier poste.

## Les tampons de géométrie : ce qui se précalcule, ce qui ne s'y prête pas (26 décembre 2026)

Mesure par instruction de `buildWorldSteps` (Node, à chaud, Col des Érables, Noël + hiver, précalcul coupé) et volume de géométrie produit :

| Morceau | Coût | Volume produit | Décision |
|---|---|---|---|
| Relief lointain (`Terrain.build`) | 370 ms, dont **208 à 383 pour l'échantillonnage des hauteurs** | 72 000 sommets | **précalculé : les hauteurs** |
| Vélodrome (dans `buildPlaces`) | 281 à 327 ms, dont 144 à 162 pour les normales adoucies | 185 000 sommets, 6,7 Mo | **accéléré** (clé numérique) |
| Route (`buildRoad`) | 354 à 421 ms, dont ≈ 300 pour 20 bandes | **601 000 sommets, 24,7 Mo** | **accélérée** (points de l'axe partagés) ; pas précalculée |
| Montagnes réelles | 94 à 128 ms | 306 000 sommets, 12 Mo | laissées |
| Eau | 103 ms | 185 000 sommets, 6,7 Mo | laissée |
| Route du ciel | 110 à 135 ms | 58 000 sommets, 2,3 Mo | laissée |

**Pourquoi la géométrie ne s'écrit pas en bloc** : les instances précalculées pèsent 64 octets pour des dizaines de microsecondes de calcul ; un sommet de route pèse ≈ 41 octets pour **0,5 µs** de calcul. La route fait 24,7 Mo bruts : la télécharger, la décompresser et la copier coûterait plus que les 300 ms qu'elle épargne. Quand le volume est grand et le calcul par sommet petit, on **accélère le calcul** au lieu de l'écrire.

- **Relief lointain** : `gridMeshSteps` cherche pour chacun des 72 000 sommets le sol le plus bas autour de lui (neuf lectures du relief près des routes). Les hauteurs (f32, telles que le maillage les garde) et les talus entre deux lacets (u8) s'écrivent (`baked-terrain.ts`, +219 Ko, plans d'octets) ; le reste du maillage (normales, couleurs, parois, pré) se recalcule depuis elles. `baked-world.test.ts` compare bit à bit tous les attributs du maillage.
- **Vélodrome** : `softenNormalsSteps` formait une chaîne par sommet pour regrouper ceux d'un même point. Une clé numérique (hachage entier, collisions écartées par comparaison des coordonnées au millimètre) donne **exactement les mêmes normales** (`velodrome-normals.test.ts`, comparé à l'ancienne recherche) pour la moitié du temps.
- **Route** : chaussée, bas-côtés, lignes et bordures (une vingtaine de bandes) refont, pour chaque tronçon de 4 m, la place, le cap et la hauteur du même point de l'axe. `RoadSamples` (`road-samples.ts`) les retient : mêmes sommets (`world-ribbon.test.ts` les compare à l'ancien calcul sur tout le réseau), ≈ 40 ms de moins.

Mesure (navigateur, Col, Noël + hiver, mode développement, 4 passages, calculé contre précalculé) :

| | Calculé | Précalculé | Écart |
|---|---|---|---|
| Ordinateur, génération du monde | 4 076 ms | 2 178 ms | −47 % |
| Ordinateur, première image | 10,6 s | 8,5 s | −2,1 s |
| Téléphone ×4, génération du monde | 24,8 s | 13,3 s | −46 % |
| Téléphone ×4, première image | 46,9 s | 36,3 s | −23 % |

Le fichier `winter-xmas` pèse 2,18 Mo, les deux autres 1,81 et 1,88 Mo (gzip). Les accélérations (vélodrome, route) touchent aussi le monde calculé, mais leur effet (≈ 100 à 150 ms) se perd dans le bruit du navigateur ; il se lit dans la mesure par instruction ci-dessus. Aucun Pixel 9 mesuré. **Reste** : eau, montagnes réelles et route du ciel (≈ 350 ms à elles trois, 3 à 12 Mo de géométrie : à accélérer plutôt qu'à écrire), les textures d'usure du sol (0,5 s), et les shaders (14 s sur ×4), premier poste.

## Le lancement en production sur un vrai Pixel 9 (26 décembre 2026)

Le banc compilé comme l'application (`BENCH_OUT=… npx vite build -c tools/perf/vite.bench.config.ts`, puis `vite preview` ; code minifié, monde précalculé, three.js à part), sur le Pixel 9 par USB (`ANDROID=1`), Col Noël + hiver, `quality=low`, 923 × 411, WebGL2, main du 26/12 avec #342 et #346. Six passages de suite ; le téléphone chauffe (33,7 → 37 °C).

| Passage (téléphone froid → chaud) | 1er (cache vide) | 2e | 3e | 4e | 5e | 6e |
|---|---|---|---|---|---|---|
| Première image | 24,4 s | 24,9 s | 25,3 s | 34,9 s | 39,2 s | 37,6 s |
| dont `compileMs` | 3,8 s | 3,5 s | 3,9 s | 5,7 s | 5,8 s | 5,5 s |
| Tâches longues du lancement | 4,4 s | 4,8 s | 4,7 s | 6,7 s | 8,8 s | 7,3 s |

Chronologie du premier passage (ms depuis la navigation) : GPU prêt 1 768 → mise en page 4 831 → **monde construit 15 983 (11,2 s)** → préparation du terrain et du décor proches 20 283 (4,3 s) → shaders 24 128 (3,8 s) → première image 24 380. `ride:rest` (tous les programmes préparés en tâche de fond) arrive 13 à 16 s plus tard. En roulant : 56 à 58 i/s à froid, 50 à 54 i/s à chaud (plafond de l'écran à 60 ; 95e centile 33 ms à chaud).

Constats :
- **Le serveur de dev ne change presque rien au lancement** (25 à 26 s mesurés sur le même téléphone, monde précalculé à jour). Les 51 s de l'essai ci-dessus venaient de fichiers précalculés périmés dans les arbres de test (leur clé ne correspondait plus au code : le monde se recalculait en entier). **Avant tout banc de lancement, relancer `npm run bake` dans l'arbre mesuré.**
- **Le monde reste le premier poste du lancement, même précalculé : 11 s sur 24**, puis le terrain et le décor proches (4 s) et les shaders (4 s). Les prochains gains se jouent là.
- **La chauffe pèse plus que n'importe quel réglage** : +50 % de lancement entre le premier et le quatrième passage de suite.
- Mesuré sur le réseau local (USB) : le téléchargement de ~12 Mo (monde précalculé, three.js, modèles) n'est pas compté.

### Ce qui est encore calculé malgré le précalcul (profil du lancement, 26 décembre 2026)

Profil du processeur du lancement entier, Pixel 9 (serveur de dev, monde précalculé à jour), temps propre par fonction : `nearestRoad` 1,7 s, `groundAlt` 1,3 s, `groundColor` 1,2 s, ramasse-miettes 1,1 s, `heavySteps` 0,8–1,1 s, `query` 0,7 s, `fromBufferAttribute` 0,6 s, `valueNoise` 0,6 s, `waterAt` 0,5 s, `scan`, `fade`, `queryNearest`, `computeVertexNormals`, `bendRadius`, `roundBends` de 0,3 à 0,4 s chacun. Qui les appelle (profil ordinateur, mêmes proportions) : **les cases de terrain proches du départ** (`primeSteps` → `updateSteps` → `build` → `gridMeshSteps` → `groundColor` / `groundAlt` → `nearestRoad`) et **la végétation et les bordures** (`sow` → `verge` → `tuftSteps` → `groundY`). Le terrain lointain (`backdropSteps`) et les bâtiments réels ne pèsent presque rien (précalculés). Ce qui reste, c'est donc le terrain et la végétation **autour du point de départ**, recalculés à chaque lancement alors que le départ d'une course ne change pas.

### Les textures du sol dans un worker (26 décembre 2026)

Relevé étape par étape du lancement sur le Pixel 9 (Col Noël + hiver, monde précalculé, téléphone froid, première image à 24,5 s ; chaque étape en ms de la page, `timed` autour des `yield*` de `buildWorldSteps`) : terrain proche du départ 4 730, route 2 200, relief lointain 1 453, **usure du sol (`bakeGroundWear`) 1 414**, décor proche 1 269, **bruit (`bakeNoise`) 956**, lieux 932, bâtiments réels 852, eau 709, montagnes 350, route du ciel 302, Noël 236.

Le bruit et l'usure du sol (2,4 s) ne dépendent ni de la course ni du départ : une fonction pure de `scale` (1 ou 0,5). **Retenu** : `TextureBakeJob` (`world/texture-bake-job.ts`) les fait calculer par un worker (`texture-bake.worker.ts`, 6 Kio, rien d'autre que les peintres purs : `core/noise-bytes.ts`, `ground-paint.ts`) dès que `RideView.create` démarre, pendant le plan du monde ; la vue attend sa réponse après le plan (`textures.settled`), installe les octets (`adoptNoise`, `adoptGroundWear`, transférés sans copie) et le monde trouve `bakeNoise` / `bakeGroundWear` sans rien à faire. Sans worker (tests, vieux navigateur) ou s'il échoue : le monde calcule comme avant. Pas de téléchargement de plus (le précalcul en fichier aurait coûté 1,3 Mo de bruit).

Pixel 9, bundles de production, **à chaud** (38 °C, gros cœur de 1,4 à 2 GHz, passages enchaînés sans attendre le refroidissement, 12 passages en ABBA, médiane de 6) :

| | main | Textures dans un worker |
|---|---|---|
| Construction du monde (`ride:world` − `ride:layout`) | 20,6 s | **16,3 s** (−21 %) |
| Première image | 44,4 s | **40,4 s** (−9 %) |
| Shaders / tâches longues | 6,2 s / 9,2 s | 6,8 s / 9,2 s (inchangés) |

Le premier passage de main (29 s, avant que le téléphone ne soit au plafond de chauffe) a lancé le tableau à froid : écarté de la médiane, il montre surtout que la chauffe pèse plus (+50 %) que n'importe quelle optimisation de lancement. Chauffé, le gain en secondes est plus grand qu'à froid (4,3 s contre 2,4 s de travail retiré) : le processeur ralenti rend chaque milliseconde de la page plus chère.

## Le décor de Noël : un lot par sorte d'objet, pas par case (26 décembre 2026)

Recensement du Col (Noël + hiver) : **6 209 lots d'instances, dont 5 700 de 16 instances ou moins**. Presque tous sont ceux de Noël : le décor était rangé par cases de 300 m, une par sorte d'objet (sapin, cadeau, bonhomme, sucre d'orge, poteau, et cordon, ampoules et halo des deux guirlandes), soit onze lots par case et 2 à 6 instances chacun. À chacun son état de nœuds (three.js y met l'identité du lot) et son appel de dessin, pour tous les passages d'ombre.

Banc (Col, Noël ou hiver seul, 8 km/h, téléphone ×4 `quality=low`) : l'hiver seul ne coûte presque rien (151 appels de dessin, 17,7 ms par image au 50e centile) ; **Noël seul ajoute 64 appels et fait passer le processeur de 28 à 41 ms par image** (image au 50e centile 17,7 → 44,7 ms).

**Retenu** : `buildChristmas` fait **un lot par sorte d'objet pour tout le réseau**, dont `NearbyInstances` ne garde que les instances à portée du cycliste (650 m ; 250 m pour halos et cordons de sapins, comme avant), recompactées en tête du lot tous les 20 m. Plus de lot par case, donc plus de sphère englobante par case : les lots ne sont plus écartés du champ (`frustumCulled = false`), et ce qui est derrière le cycliste est dessiné (ses sommets seulement).

| Col, Noël + hiver, 8 km/h (médiane de 4) | Cases (main) | Un lot par sorte |
|---|---|---|
| Appels de dessin, ordinateur | 221 | **174** |
| Appels de dessin, téléphone ×4 | 215 | **166** |
| Triangles, ordinateur / téléphone ×4 | 2,58 M / 2,00 M | 2,80 M / 2,22 M (+9 à +11 %) |
| Téléphone ×4, image au 50e centile | 45,2 ms | **36,2 ms** (−20 %) |
| Téléphone ×4, image au 95e centile | 62,8 ms | **52,4 ms** (−17 %) |
| Téléphone ×4, images par seconde | 21,3 | **29,4** |
| Ordinateur, image au 50e centile | 17,1 ms | 17,2 ms (plafonné par l'écran) |
| Lancement, `compileMs` ordinateur / téléphone ×4 | 1,88 s / 14,1 s | **1,53 s / 11,5 s** (−18 %) |
| Première image, ordinateur / téléphone ×4 | 8,0 s / 48,1 s | 7,5 s / 45,5 s |

Le prix : 9 à 11 % de triangles en plus (ce qui est derrière le cycliste n'est plus écarté par case).

**Sur un vrai Pixel 9** (Chrome 159, serveur de dev par USB, 923 × 411, `quality=low`, Col Noël + hiver, 8 km/h, `ANDROID=1` dans `tools/perf/run-bench.mjs`, trois tours en alternance, médiane de 8 passages) :

| | main | Un lot par sorte |
|---|---|---|
| Appels de dessin | 235 | **181** |
| Triangles | 2,10 M | 2,28 M (+8,5 %) |
| Processeur par image, 50e / 95e centile | 18,2 / 29,5 ms | **13,9 / 26,2 ms** (−24 % / −11 %) |
| Images par seconde | 47,5 | **53,3** |
| Shaders du lancement (`compileMs`) | 6,35 s | **5,21 s** (−18 %) |
| Première image | 54,1 s | 51,5 s |

Le gain du substitut ×4 (−20 % d'image) se confirme, en processeur (−24 %). La carte graphique du Pixel 9 n'est pas limitante : les triangles en plus ne coûtent rien. **Le téléphone chauffe** (29 → 37 °C en une demi-heure, gros cœur de 3,1 à 1,7–2 GHz, 57 → 44 i/s sur la même version) : les tours alternent les deux versions pour répartir la chauffe, mais les valeurs absolues d'un tour à l'autre ne se comparent pas. Le Pixel 9 tient les 60 i/s à froid ; son lancement reste le point faible (10 s de tâches longues, première image à 24–26 s à froid avec un monde précalculé à jour ; les 51–54 s de ce tableau sont ceux d'un monde recalculé, fichiers précalculés périmés dans ces arbres). Les comparaisons avant / après ci-dessus restent valables : les deux côtés étaient dans le même cas.

## Les shaders : où va la compilation du lancement (26 décembre 2026)

Mesure (Col, Noël + hiver, serveur de développement, `SPY=1` dans `tools/perf/run-bench.mjs` : modules WGSL et pipelines demandés au GPU, et leur durée) :

- **73 pipelines** de rendu (57 `MeshStandardNodeMaterial`, 12 `MeshBasicNodeMaterial`), 138 modules, 1,4 Mo de WGSL.
- `compileAsync` les crée **un par un** : il attend chaque pipeline avant de construire le shader de l'objet suivant (`inflightMax = 1`). À froid (premier lancement, ou cache de Chrome vidé), un pipeline coûte 115 ms en médiane (jusqu'à 870) : **8,4 s de file d'attente, processeur de la page inactif**. À chaud (cache du GPU rempli), 2 ms chacun.
- **À chaud, le temps est du JavaScript** : sur le profil du téléphone ×4, la fenêtre de `compileAsync` (14,2 s) est occupée à 94 % par le constructeur de nœuds de three.js (`NodeBuilder.buildAsync` : `setup`, `analyze`, `generate` du WGSL, 12,2 s). 269 objets passent, **154 états de nœuds** sont construits (10 à 17 ms chacun sur ordinateur) pour 71 pipelines : three.js r186 ajoute l'identité d'un `InstancedMesh` à la clé de l'état (`RenderObject.getMaterialCacheKey`), chaque lot reconstruit donc un état dont le WGSL est identique à celui d'un autre (le pipeline, lui, est partagé par son texte). Partager l'état entre lots n'est pas possible : il porte les attributs d'instance de chaque maillage.

**Retenu : créer les pipelines en recouvrement** (`render/core/pipeline-compiler.ts`, `compileOverlapped`). `compileAsync` fait son travail (WGSL de chaque objet, tranche par tranche) mais n'attend plus chaque pipeline : jusqu'à 8 se créent pendant que le suivant se construit, et l'appel ne rend la main qu'une fois tous prêts. Cela passe par `renderer._pipelines.getForRender` (privé, three.js r186) ; s'il n'existe plus, retour à `compileAsync` seul. Utilisé au lancement de la sortie (`RideView.create`) et à la préparation du garage ; pas dans `compileRest`, qui compile un objet à la fois en tâche de fond.

| Col, Noël + hiver, `compileMs` | En file | En recouvrement |
|---|---|---|
| Ordinateur, **à froid** | 9,1 s | **3,1 s** (−66 %) |
| Ordinateur, à chaud | 2,0 s | 1,8 s |
| Téléphone ×4, **à froid** | 21,4 s | **15,2 s** (−29 %) |
| Téléphone ×4, à chaud | 14,1 s | 13,8 s |

À froid, la première image de l'ordinateur passe de 15,1 à 8,9 s. À chaud il n'y a presque rien à gagner : le JavaScript est le plafond. Aucun pipeline ne se compile plus tard (`blockingPipelines` vide), le rendu est inchangé. Les erreurs de réseau que la page journalise en développement sont les mêmes sans ce changement.

**Essayé, sans effet** : créer un pipeline minuscule dès que le moteur existe, pour payer d'avance l'initialisation du compilateur du GPU (0,9 à 1,6 s sur le premier pipeline) : le premier vrai pipeline coûte autant ; retiré.

**Le cache du WGSL entre deux lancements ne tient pas** :
- Ce que `NodeBuilder` produit n'est pas que du texte : l'état construit porte les nœuds eux-mêmes (uniformes mis à jour à chaque image, attributs, liaisons, observateur de matière). Rejouer le WGSL sans rejouer `setup` et `analyze` laisserait un état sans nœuds ; au mieux on saute `generate`, soit un quart de la construction (≈ 3 s sur 12 en ×4), pour un format qui lie les noms de variables aux identifiants de nœuds.
- **Où va le temps** (relevé par type d'objet, ordinateur, à chaud) : 152 constructions, dont **117 pour des lots d'instances (1,12 s sur 1,47 s)**, 32 pour des maillages simples (0,32 s), 3 pour le coureur. Chaque `InstancedMesh` construit son propre état parce que sa matrice d'instances est un nœud lié à ses données (`buffer(instanceMatrix.array)` ou des attributs entrelacés, `nodes/accessors/Instance.js`) : en partager un entre deux lots ferait dessiner l'un avec les matrices de l'autre.
- **Reporter les lots après la première image ne supprime pas ce coût, il le déplace** : lots masqués pendant `compileAsync`, la compilation tombe de 1,9 à 0,6 s, mais la première image arrive aussi tard (8,2 à 9,5 s) : le premier rendu construit alors leurs états.

**Reste** : moins de lots au lancement (fusionner en un seul maillage statique les petits lots d'une même matière, ceux de quelques instances), ou une version de three.js qui ne lie plus l'identité du lot à la clé (le TODO de `RenderObject` y renvoie). Aucun Pixel 9 mesuré.

## Les lots du décor proche, vides au départ, ne se préparent plus au lancement (26 décembre 2026)

Sur les 122 lots d'instances que le lancement construit, **53 sont vides** (`count === 0`) : les rues, le mobilier et les villages de Mont-Tremblant, que `NearbyInstances` et `GroundedInstances` ne remplissent qu'à l'approche du cycliste. Ils ne se dessinent pas, mais three.js leur construisait quand même leur état de nœuds (475 ms sur ordinateur, près de 2 s sur le téléphone ×4).

**Retenu** : un lot vide est caché (`mesh.visible = n > 0`, dans les deux classes), et le lancement l'ignore. Après la première image, `compileLatentLots` (`render/core/precompile.ts`, lancée par `RideView.compileTheRest` avant `compileNearbyLots`) les prépare un à un, 30 ms entre deux, comme le reste du décor : un lot qui se remplit plus tard ne fige pas la sortie. Un lot montré entre-temps est sauté : son premier dessin l'a préparé. Les lots sont repérés par `userData.latentLot`.

| Col, Noël + hiver, à chaud (médiane de 6) | #336 seule | Avec les lots latents |
|---|---|---|
| Ordinateur, `compileMs` | 1,82 s | **1,30 s** (−29 %) |
| Ordinateur, première image | 8,5 s | 9,9 s (dans le bruit : 9,5 à 12,9 s d'un passage à l'autre sur les deux arbres) |
| Téléphone ×4, `compileMs` | 13,9 s | **9,9 s** (−29 %) |
| Téléphone ×4, première image | 48,2 s | **43,3 s** (−10 %) |

La différence avec l'essai précédent (tous les lots masqués pendant la compilation, première image inchangée) : ici les lots cachés ne sont pas dessinés à la première image, puisque vides, donc rien n'est reporté sur elle. Une première mesure lancée deux fois à la fois a été jetée ; celle-ci est unique.

## L'eau, les montagnes réelles et la route du ciel accélérées (26 décembre 2026)

Les trois restes de la section précédente, mesurés un à un (Node, à chaud, Col des Érables, 4 passages), puis accélérés **sans rien changer au monde** : le monde entier (9 475 objets, été simple et hiver + Noël) a été haché sur la branche d'avant et sur celle-ci, attributs, index et matrices : **aucune différence**.

| Morceau | Avant | Après | Ce qui coûtait |
|---|---|---|---|
| Route du ciel | 118 ms | **42 ms** | `ribbonGeometry` rappelait `section(i)` (point de la route, cap, hauteur) pour chacun des 36 sommets d'un pas : 36 fois le même calcul |
| Montagnes réelles | 100 ms | **44 ms** | la grille couvre toute la région, dont la part sous le relief proche : plus de la moitié de ses 62 600 sommets (position, pente, couleur : 1 µs chacun) n'allaient dans aucun triangle (48 000 triangles gardés) |
| Eau | 96 ms | **80 ms** | 144 000 mesures de distance à la rive, chacune sur tous les côtés du contour |

- **Route du ciel** : chaque coupe du ruban est calculée une fois et sert aux deux pas qui la bordent ; les sommets s'écrivent directement dans des tableaux de taille connue au lieu de s'empiler dans des listes. `ribbonGeometry` se compare, sommet par sommet, à l'ancien calcul (`sky-road.test.ts`, copie de l'ancien dans le test).
- **Montagnes réelles** : on choisit d'abord les mailles gardées, puis on ne place et ne colore que les sommets qu'elles citent ; le coin d'une maille se place dans le monde une fois pour ses quatre mailles. Le maillage est identique à l'ancien (comparé bit à bit sur les trois régions, été et hiver) ; `real-mountains.test.ts` vérifie qu'aucun sommet ne reste à l'origine ni sans couleur, ce que donnerait un sommet oublié.
- **Eau** : `ShoreLine` (`domain/course/shore.ts`) prépare les côtés d'un contour une fois (différences, longueur, boîte) ; pour chaque point, il part du côté qui était le plus proche du point précédent et ignore les côtés dont la boîte est plus loin, avec une marge pour les arrondis. Même distance au bit près que `shoreDistance` (`shore.test.ts`). `waterAt` sert aussi au relief et au sol : ils en profitent. Les normales d'une surface plane à hauteur constante valent toutes (0, 1, 0) : on les écrit au lieu de les calculer (15 ms ; `world-water.test.ts` les compare à `computeVertexNormals`).

**Mesure** (navigateur, Col, Noël + hiver, mode développement, 4 passages, branche d'avant contre cette branche, dans la même session) , génération du monde du **monde précalculé** (le cas de production) :

| | Avant | Après |
|---|---|---|
| Ordinateur | 2 210 ms | 2 109 ms (−5 %) |
| Téléphone ×4 | 13,7 s | 12,4 s (−9 %) |
| Téléphone ×4, monde calculé | ≈ 24,8 s | 24,4 s |

Les trois morceaux pèsent peu à l'échelle du monde : le gain tient dans la fourchette de bruit du navigateur (il se lit mieux dans la mesure par instruction du tableau du haut). Le premier passage du téléphone ×4 « avant, calculé » (51,7 s, shaders 28 s) est écarté : la machine était chargée, ses shaders ont mis deux fois leur temps habituel. La première image ne bouge pas (34,6 s contre 34,5 s). Aucun Pixel 9 mesuré.

**Reste** : les 80 ms de l'eau sont surtout la distance à la rive des points loin du bord (on pourrait les écarter sans les mesurer, la distance étant 1-lipschitzienne : ≈ 30 ms), l'ascenseur du ciel (15 ms de matières), les textures d'usure du sol (0,5 s), et les shaders (14 s sur ×4), premier poste.

## Les ruelles de Montréal ne figent plus le lancement (25 décembre 2026)

**Régression du 24 décembre**, trouvée en mesurant des points de contrôle de `main` un à un (banc de la sortie, Intel UHD 630, 1920 × 960, Vite) puis par bissection : les tâches longues du lancement passent de **≈ 180 ms à ≈ 1 500 ms** entre `83898381` (23/12) et `ae2ef29b` (PR #294, carrefours de Montréal). Le monde est un seul réseau : ce coût tombait sur **tous** les parcours, La Rive et le Col comme Montréal. Les images par seconde en roulant n'avaient pas bougé (Montréal 45 → 60 en une semaine) : le défaut ne se voit qu'au lancement, comme un gel à la fin du chargement.

- **Cause** : `alleySpots` (`render/world/cross-streets.ts`) essaie un point tous les 2 m de chaque rue, des deux côtés, d'un seul bloc, et calculait d'abord les 12 points de la ruelle puis leurs `nearestRoad` et `groundY` pour presque tous (132 000 et 66 000 appels) avant de regarder si des immeubles bouchaient le passage. **1 106 ms d'un bloc** sous Node, à 1,8 s de la construction du monde.
- **Correction** : `alleySpotsSteps` (un `yield` tous les 16 essais) et des contrôles du moins cher au plus cher : immeubles sur les 12 points, murs de part et d'autre, puis seulement le sol, les rues transversales et `nearestRoad` sur les rares candidats (768 et 384 appels). **1 106 → 50 ms, mêmes 32 ruelles** aux mêmes places (empreinte dans `cross-streets.test.ts`). Plus longue tranche de la construction du monde : 1 152 → 56 ms (`WORLD_STEPS='15 christmas'`).
- **Navigateur**, A/B alterné, tâches longues du lancement : 1 200 à 1 500 ms → 140 à 410 ms.
- **Leçon** : un parcours ajouté pour un seul itinéraire se paie au lancement des autres tant que le monde est commun. Après toute PR qui ajoute du calcul dans `buildWorldSteps`, lancer `WORLD_STEPS='15 christmas' npx vitest run tools/perf/world-steps.test.ts` : aucune tranche au-dessus de 50 ms.

## Le mur des sorties (30/12/2026)

Trois affiches de sorties et « Proposer une sortie » au mur de droite ; face au mur, le bureau et le montant de la porte s'effacent. Appels de dessin lus sur la vraie page (serveur de dev, 844 × 390, rendu logiciel, trois sorties prévues), `main` puis la branche :

- **Garage au repos** : 62 → 70 appels (+2 par affiche accrochée, +1 le bureau à part, +1 le montant), +42 triangles.
- **Face au mur** : 21 appels et 3 400 triangles (la pièce sort du champ).
- **Au repos, rien ne se redessine de plus** : une affiche n'est repeinte que si ce qu'elle montre change (le compte à rebours d'une salle ouverte : toutes les 15 s au repos, chaque seconde face au mur, un canevas de 700 × 980).
- Non mesuré : les images par seconde (le rendu logiciel n'en dit rien) et les téléphones réels.

