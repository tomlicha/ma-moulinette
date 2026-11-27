# Parcours : de vraies routes

Spécification permanente. Première route livrée : **l'Alpe d'Huez** (27 novembre 2026). Suivront la Route des Crêtes (Cassis, La Ciotat) et Red Rock Canyon.

## Ce que Tom a demandé

Des routes plus longues (sorties de 45 min à 1 h 30), dans d'autres paysages. Deux séries de tracés inventés ont été refusées (« ils ont tous la même forme », « une forme de peigne bizarre ») ; la demande est devenue : **de vraies routes, sous leur vrai nom, avec leurs vraies données** (« les joueurs seront contents de monter la vraie Alpe d'Huez »).

**Règle :** on n'invente ni ne met à l'échelle aucun tracé, aucun profil, aucun relief. Tout vient de données publiques, par un script qu'on peut relancer.

## Décisions

- **Un monde par route**, choisi par son parcours sur l'accueil. L'Alpe (717 à 1 841 m) ne se raccorde pas aux Érables (0 à 650 m) sans fausser les altitudes.
- **Vrai profil** à l'écran, dans la vitesse et dans le fichier FIT ; **résistance envoyée au home-trainer plafonnée à ±10 %** (`TRAINER_MAX_GRADE_PCT`, `src/app/grade-controller.ts`). Avec les vitesses virtuelles, c'est la pente du parcours qui est plafonnée avant le calcul du braquet.
- **Relief réel à l'image** (pas d'exagération ×1,6 comme aux Érables) : une rampe à 13 % exagérée aurait l'air d'un mur.
- **L'Alpe se fait en aller-retour** : montée, demi-tour en haut, descente, demi-tour en bas, et ainsi de suite. Pas de panneau de carrefour aux demi-tours.

## L'Alpe d'Huez

| | |
|---|---|
| Tracé | D 211 du centre du Bourg-d'Oisans (rue de la Petite Rive) à la station (haut de l'avenue du Rif Nel), 14,6 km. Le départ est environ 800 m avant le pied officiel (13,8 km) |
| Altitudes | 717 m au départ, 1 841 m en haut ; +1 130 m sur l'aller-retour (29,3 km) |
| Pentes | 7,3 % le premier kilomètre de montée, 10,2 % le deuxième, 13,4 % au plus raide (au 10e kilomètre), 2,4 km au-delà de 10 % |
| Virages | **21 épingles**, repérées sur le tracé (`findHairpins` : le cap tourne de plus de 120° sur 80 m), de 800 m environ (virage 21) à 1 700 m (virage 1), chacune avec son panneau |
| Durée | Montée : 1 h 52 à 150 W, 1 h 34 à 180 W, 1 h 19 à 220 W (80 kg) ; aller-retour : 2 h 10, 1 h 52, 1 h 36 |

Plus long que la cible de 1 h 30 : c'est la vraie montée, Tom en est averti.

### Données (`tools/routes/`)

- `alpe-dhuez.mjs` → `src/domain/course/courses/alpe-dhuez-data.ts` : itinéraire OSRM (`routing.openstreetmap.de`, profil voiture) sur OpenStreetMap ; la ligne rééchantillonnée tous les 4 m puis simplifiée à 0,6 m près (les lacets gardent leurs points) ; altitudes **IGN RGE ALTI** tous les ~20 m. Copernicus (maille de 90 m) donnait des pentes fausses de 20 à 30 % dans les lacets.
- Tracé et altitudes au demi-mètre, en écarts d'un point au suivant : ils sont chargés au lancement, dont le poids est compté (3,1 Kio compressés, trois fois moins qu'en clair).
- Le profil est lissé dans `alpe-dhuez.ts` (moyenne glissante sur ±6 points, deux passes, fenêtre entière jusqu'aux bouts) : plus court, il garde des pics à 17-24 % dans les épingles, où le relief mesuré n'est pas celui de la chaussée ; rétrécie aux bouts, un faux 14 % juste avant l'arrivée.
- `alpe-terrain.mjs` → `alpe-dhuez-terrain.ts` : le relief IGN autour de la route (tous les 50 m, la boîte de la route élargie de 1,8 km) et jusqu'à l'horizon (tous les 250 m, 32 km de côté). Seule la vue 3D l'importe (chargée à la demande) : le lancement de l'application ne le paie pas.
- 111 m passent par le « Chemin du Village à l'Alpe » (Huez) au lieu de la D 211 : choix du routeur, laissé tel quel.

**Crédits**, affichés avec le monde (accueil sur ordinateur, carte du monde partout) : « Tracé © les contributeurs d'OpenStreetMap (ODbL) · relief IGN (Licence Ouverte) ».

## Comment c'est construit

### Plusieurs mondes, un seul réseau logique

- Chaque monde est un `RoadNetwork` avec ses coordonnées locales (`x` vers l'est, `z` vers le sud, depuis son départ) : pas de décalage de 100 km, three.js perdrait en précision.
- `RoadNetwork.join` les réunit (`src/domain/course/courses/worlds.ts`, `WORLDS`) : le trajet, le protocole temps réel et le serveur ne voient qu'un réseau ; les routes sont partagées, pas recopiées. **Un nouveau monde s'ajoute en fin de liste** : le protocole désigne une route par son rang. Ajouter un monde change `networkSignature` : **le Worker se déploie avec l'application** (un ancien client est invité à recharger).
- `worldOf(courseId)`, `worldOfEdge(edgeId)`, `Journey.world` : le monde d'un parcours, d'une route, du trajet (celui où l'on a rejoint un coureur, s'il y a lieu). Le rendu, la carte de sortie, la carte du monde, les profils et `validateNetwork` prennent **un monde à la fois**.
- Serveur (`src/server/room.ts`) : les mondes sont écartés d'un million de mètres dans l'index spatial, la gestion d'intérêt ne mêle pas leurs coureurs. Client : `ridersHere` (composition) ne garde que les coureurs du monde où l'on roule, pour l'affichage comme pour l'aspiration.
- `RideViewLoader.follow` refait la vue 3D quand le monde à dessiner change (choix d'un parcours sur l'accueil, départ derrière un coureur, séance de groupe), sans compter de perte du GPU ; une construction dépassée est jetée.

### Règles propres à un monde (`NetworkDef`)

- `rules` : pente maximale (14 % pour l'Alpe) et écart minimal entre deux passages de route (25 m : deux branches de lacet sont à 28 m au plus près). Les Érables gardent 10 % et 60 m.
- `terminus` sur un nœud : bout de route, une seule route y mène, on y fait demi-tour ; `validateNetwork` n'y voit pas de cul-de-sac.
- `CourseDef.back` : aller-retour ; `courseLegs` donne les routes dans leur sens de marche, retour compris (statistiques, profils, cartes, route suivante du parcours).
- `landscape` : exagération du relief (1 pour l'Alpe), fond de vallée et limite des arbres (720 m et 2 050 m) ; `tagline` (« Oisans · Été ») et `credit`.

### Les 21 virages

`numberedHairpins` sur le monde : la vue 3D repère les épingles sur le tracé (`findHairpins`, `src/domain/course/hairpins.ts`) et les numérote comme sur place, du 21 en bas au 1 en haut. Chaque panneau (`src/render/world/hairpin-signs.ts`) se dresse au sommet de son épingle, à l'extérieur, face à la chaussée, à 1,3 m du bord : « VIRAGE », le numéro, l'altitude du virage ; lisible des deux côtés, en montant comme en descendant. Tous les numéros sont sur une seule texture (deux appels de dessin pour les 21 panneaux). Le repérage se fait dans la vue 3D, chargée à la demande, et pas au lancement (budget).

Les vrais panneaux portent aussi les noms des vainqueurs d'étape au sommet ; ils n'y sont pas, faute d'une liste vérifiée virage par virage.

### Demi-tour

`uTurnPoint` (`src/domain/course/track.ts`) : une raquette, comme sur une placette. Écart à droite de 60°, tour d'un cercle de 6,9 m de rayon centré sur le bout de la route par la gauche, retour à droite sur la route en sens inverse ; le cap tourne sans à-coup. La boucle tient dans la plaque d'asphalte de 12 m posée sur chaque nœud.

### Rendu d'un monde réel

- `WorldLayout` : `base` (altitude posée au zéro de l'image : le plus bas du relief mesuré), `relief` du monde, `farAlt` = relief mesuré (`layeredHeightAt`, la grille fine puis la grossière, en fondu à son bord).
- Étages de végétation : `ecoAlt` cale le fond de vallée sur 0 et la limite des arbres sur celle des Érables (340 m) ; les seuils de `vegetation.ts`, du sol et des rochers s'appliquent tels quels. À l'Alpe : sapins à partir de 1 150 m environ, arbres qui se raréfient de 1 620 à 2 050 m.
- Horizon : `buildRealMountains` (`real-mountains.ts`) dessine la grille grossière à facettes (prairie, forêt, roche au-dessus de 2 450 m et sur les faces raides, neige au-dessus de 2 950 m) à la place de la chaîne inventée des Érables.
- Les Érables ne changent pas : `base` 0, `ecoAlt` identité, même chaîne ; l'empreinte `world-layout-golden.test.ts` est inchangée.

## Reste à faire

- **À vérifier sur l'appareil** (pas couvert par les e2e, qui n'ont pas de GPU) : l'image de l'Alpe sur les cinq profils, la durée de construction de la vue (le relief réel ajoute environ 37 000 altitudes) et la fluidité.
- Noms des vainqueurs sur les panneaux (avec une source vérifiée), bâtiments du Bourg et de la station.
- Route des Crêtes, puis Red Rock Canyon (données déjà prêtes dans le brouillon, hors dépôt) : même chaîne d'outils.
