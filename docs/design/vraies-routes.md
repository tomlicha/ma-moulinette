# Parcours : de vraies routes

Spécification permanente. Première route livrée : **l'Alpe d'Huez** (27 novembre 2026), puis **le parcours vélo de l'IRONMAN 70.3 Mont-Tremblant** (27 novembre 2026, à la demande de Tom), puis **le circuit du Grand Prix Cycliste de Montréal** (29 novembre 2026, à la demande de Tom). Suivront la Route des Crêtes (Cassis, La Ciotat) et Red Rock Canyon.

## Ce que Tom a demandé

Des routes plus longues (sorties de 45 min à 1 h 30), dans d'autres paysages. Deux séries de tracés inventés ont été refusées (« ils ont tous la même forme », « une forme de peigne bizarre ») ; la demande est devenue : **de vraies routes, sous leur vrai nom, avec leurs vraies données** (« les joueurs seront contents de monter la vraie Alpe d'Huez »).

**Règle :** on n'invente ni ne met à l'échelle aucun tracé, aucun profil, aucun relief. Tout vient de données publiques, par un script qu'on peut relancer.

## Décisions

- **Dans le monde des Érables** (depuis le 27 novembre 2026, à la demande de Tom ; elle avait d'abord son monde à part), **à l'échelle 1**. Deux choses seulement changent pour la raccorder : elle est **tournée d'un quart de tour** (elle monte vers le nord-ouest, à l'écart du reste) et **abaissée de 717 m** pour que le Bourg-d'Oisans soit à l'altitude du Village. Tracé, longueur, pentes et dénivelé sont intacts.
- **Vraies cotes à l'écran** (panneaux des virages, carte, profil du parcours, cabine du téléphérique) : `datumM`. La simulation et le fichier FIT, eux, suivent l'altitude du monde (une sortie partie du Bourg commence à 0 m) ; la montée est la même.
- **Vallée de la Romanche** : une liaison inventée et plate de 1,7 km, du Village au Bourg.
- **Vrai profil** à l'écran, dans la vitesse et dans le fichier FIT ; **résistance envoyée au home-trainer plafonnée à ±10 %** (`TRAINER_MAX_GRADE_PCT`, `src/app/grade-controller.ts`).
- **Relief réel à l'image** autour de l'Alpe (pas d'exagération ×1,6) : une rampe à 13 % exagérée aurait l'air d'un mur.
- **Au sommet**, la descente par la route (proposée d'office) ou le **téléphérique** vers le Village : 90 s, sans pédaler, à sens unique pour que l'Alpe se monte toujours à la force des jambes. On ne le prend jamais sans l'avoir demandé. La descente en cabine ne change pas l'altitude pédalée (comme l'ascenseur céleste). La gare du haut porte une rose des étoiles et une arche ; il n'y en a pas au Village, d'où partent le Col et la Rive, pour ne rien poser sur la route ni devant la porte du garage.
- **Au Bourg**, en redescendant : remonter (proposé d'office sur le parcours « Alpe d'Huez ») ou rentrer au Village.

## L'Alpe d'Huez

| | |
|---|---|
| Tracé | D 211 du centre du Bourg-d'Oisans (rue de la Petite Rive) à la station, par les rues des courses (route du Signal, avenue du Rif Nel), 15,2 km. Le départ est environ 1,3 km avant la ligne officielle ; la montée chronométrée (13,8 km) va de cette ligne à l'arrivée |
| Altitudes | 717 m au départ, 1 837 m en haut ; +1 130 m sur l'aller-retour (30,4 km) |
| Pentes | 7,3 % le premier kilomètre de montée, 10,2 % le deuxième, 12,2 % au plus raide (au 8e kilomètre), 2,1 km au-delà de 10 % |
| Virages | **21 épingles**, repérées sur le tracé (`findHairpins` : le cap tourne de plus de 120° sur 80 m), de 800 m environ (virage 21) à 1 720 m (virage 1), chacune avec son panneau. Les lacets des rues de la station, au-dessus, ne sont pas numérotés (`numberedHairpins: 21`) |
| Durée | Montée : 1 h 50 à 150 W, 1 h 32 à 180 W, 1 h 17 à 220 W (80 kg) ; aller-retour : 2 h 05, 1 h 47, 1 h 31 |

Plus long que la cible de 1 h 30 : c'est la vraie montée, Tom en est averti.

### Données (`tools/routes/`)

- `alpe-dhuez.mjs` → `src/domain/course/courses/alpe-dhuez-data.ts` : itinéraire OSRM (`routing.openstreetmap.de`, profil voiture) sur OpenStreetMap ; la ligne rééchantillonnée tous les 4 m puis simplifiée à 0,6 m près (les lacets gardent leurs points) ; altitudes **IGN RGE ALTI** tous les ~20 m. Copernicus (maille de 90 m) donnait des pentes fausses de 20 à 30 % dans les lacets.
- Tracé et altitudes au demi-mètre, en écarts d'un point au suivant : ils sont chargés au lancement, dont le poids est compté (3,1 Kio compressés, trois fois moins qu'en clair).
- Le profil est lissé dans `alpe-dhuez.ts` (moyenne glissante sur ±6 points, deux passes, fenêtre entière jusqu'aux bouts) : plus court, il garde des pics à 17-24 % dans les épingles, où le relief mesuré n'est pas celui de la chaussée ; rétrécie aux bouts, un faux 14 % juste avant l'arrivée.
- `alpe-terrain.mjs` → `src/assets/terrain/alpe-dhuez.bin` : le relief IGN autour de la route (tous les 50 m, la boîte de la route élargie de 1,8 km) et jusqu'à l'horizon (tous les 250 m, 32 km de côté). Fichier binaire (int16), téléchargé par la seule vue 3D : le lancement de l'application ne le paie pas.
- **Points de passage** : sans eux, le routeur coupe par Huez et la D 211F, et les derniers virages ne sont plus les vrais (corrigé le 30 décembre 2026 ; un test compare les virages 5 à 1 à leur place relevée).

**Crédits**, affichés avec le monde (accueil sur ordinateur, carte du monde partout) : « Tracé © les contributeurs d'OpenStreetMap (ODbL) · relief IGN (Licence Ouverte) ».

## Mont-Tremblant (IRONMAN 70.3)

| | |
|---|---|
| Parcours | Une boucle de **90,6 km** (90,1 km en vrai), celle du 70.3 (le 140.6 en fait deux) : de la station (chemin de la Forêt, chemin des Voyageurs), la montée Ryan vers le sud, **la 117 jusqu'à Labelle** (demi-tour rue Jubinville), retour par la 117, **crochet par Saint-Jovite** (ancienne 117, chemin de Brébeuf, demi-tour rue de Saint-Jovite), la montée Ryan vers le nord, **le chemin Duplessis jusqu'à Lac-Supérieur** (demi-tour), retour à la station |
| Réseau | Cinq routes, chacune prise à l'aller puis au retour : chemin des Voyageurs (0,6 km), montée Ryan (9,4 km, dont 0,7 km du chemin Duplessis), Route 117 (23,2 km), Saint-Jovite (3,3 km), chemin Duplessis (8,8 km) |
| Altitudes | 199 m à Saint-Jovite (le plus bas), 240 m à la station, 344 m au plus haut du chemin Duplessis ; +880 m sur la boucle |
| Pentes | 9,6 % au plus (une bosse du chemin Duplessis), 7 à 8 % sur la 117 et la montée Ryan ; aucune route n'a besoin d'une règle de pente à part (`maxGradePct`) |

Ordre des routes et points de demi-tour : relevés sur les tracés publics de l'épreuve (RideWithGPS, routes 16266771 et 26697855, 2016-2018) ; le site d'IRONMAN n'a pas pu être lu. Si le parcours officiel a changé depuis, il faut refaire les points de passage de `tools/routes/tremblant.mjs`.

**Écarts assumés**, tous faute d'une chaussée par sens dans le réseau :

- **Une chaussée par route** : la 117 (à chaussées séparées) suit sa chaussée nord, à l'aller comme au retour.
- **Saint-Jovite** : le vrai retour passe par la rue Demontigny et l'autre branche de l'ancienne 117 (deux rues à sens unique, à 50 m l'une de l'autre) ; le réseau refait l'aller à l'envers. C'est l'essentiel des 500 m de trop.
- **Labelle** : le demi-tour se fait sur la rue Jubinville, au bout de la bretelle de sortie ; le vrai repart par la bretelle d'entrée voisine.

### Placement

- **À l'est des Érables, tourné de trois quarts de tour** (`turns: 3`) : la 117 file vers l'est, à l'écart de tout. Saint-Jovite, le point le plus bas et le plus à l'ouest une fois tourné, est l'entrée.
- **Route des Laurentides** : une liaison inventée et plate de 4 km, de La Rive à Saint-Jovite, dans le prolongement de la rue de Saint-Jovite. À Saint-Jovite, le parcours fait demi-tour ; tout droit, on rentre à La Rive.
- **Abaissé** pour que Saint-Jovite soit à l'altitude de La Rive (8 m) : `datumM` ≈ 191 m.
- Le relief réel s'installe entre x = 3 700 et 4 500 (au-delà du vélodrome et du Col), l'exagération ×1,6 s'efface entre 3 700 et 4 300.
- Ambiance : celle des Érables, en automne (« Laurentides · Automne »), même si l'épreuve se court en juin.

### Données (`tools/routes/`)

- `tremblant.mjs` → `tremblant-data.ts` : chaque route calculée par OSRM (profil voiture) entre ses carrefours, avec le cap de passage là où la montée Ryan est à chaussées séparées (`bearings`). **Aucun point de passage dans un rond-point** : le routeur en ferait le tour complet pour le toucher. Ligne rééchantillonnée tous les 4 m, simplifiée à 2 m (la 117 est faite de longues courbes) ; altitudes **HRDEM** (LiDAR de Ressources naturelles Canada, maille de 1 m, lue à 4 m) tous les 20 m. Sur les **ponts** d'OpenStreetMap (le modèle est le sol nu, la rivière dessous), l'altitude va en ligne droite d'une culée à l'autre. Profil lissé sur ±60 m (`tremblant.ts`).
- `tremblant-terrain.mjs` → `src/assets/terrain/tremblant.bin` : relief **MRDEM** (30 m) tous les 100 m sur la boîte des routes élargie de 1,5 km (les Laurentides sont des collines arrondies), et tous les 250 m sur 44 km de côté.
- `canada-dem.mjs` : lecture des COG de RNCan par morceaux (paquet `geotiff`, à installer avec `npm i --no-save geotiff`), projection EPSG:3979 (conique conforme de Lambert).
- Carrefours placés là où les routes se séparent vraiment : au chemin des Voyageurs, le croisement avec le chemin Duplessis (pas la fourche 45 m avant) ; à l'échangeur de la 117, 50 m au sud du départ de la bretelle, qui longe d'abord la montée Ryan presque parallèlement.

**Crédits** : « Tracé © les contributeurs d'OpenStreetMap (ODbL) · relief Ressources naturelles Canada (Licence du gouvernement ouvert – Canada) ».

## Montréal (Grand Prix Cycliste)

| | |
|---|---|
| Circuit | Une boucle de **12,6 km** (12,3 km annoncés par l'épreuve, 12,5 km sur son tracé public ; 17 tours en course) : de la ligne d'arrivée, **avenue du Parc**, le chemin de la Côte-Sainte-Catherine, le boulevard du Mont-Royal, **la côte Camillien-Houde** et le chemin Remembrance, le chemin de la Côte-des-Neiges, les avenues Gatineau, Maréchal et Decelles, **la côte de la Polytechnique** (chemin de la Tour, chemin de Polytechnique), le chemin de la Rampe, le boulevard Édouard-Montpetit, l'avenue Vincent-d'Indy, le chemin de la Côte-Sainte-Catherine, **l'avenue Pagnuelo**, le boulevard du Mont-Royal, puis l'avenue du Parc en descente jusqu'au **demi-tour** et 480 m de montée jusqu'à la ligne |
| Réseau | Cinq routes : avenue du Parc (de la ligne au pied de la côte, 0,6 km, prise à l’aller puis au retour), côte Camillien-Houde (3,5 km), côte de la Polytechnique (3,4 km), avenue Pagnuelo (3,6 km), avenue du Parc (de la ligne au demi-tour, 0,5 km, aller et retour) |
| Altitudes | 59 m au demi-tour (le plus bas), 78 m sur la ligne, 211 m en haut de la côte Camillien-Houde ; +270 m par tour (269 m annoncés) |
| Pentes | Camillien-Houde : 1,7 km vers 7,6 % du pied au sommet ; la rampe de la Polytechnique à 10-12 % ; Pagnuelo vers 7 % ; l'arrivée vers 4 %. Plafond de pente du circuit : 14 % (`maxGradePct`) ; le home-trainer reste plafonné à ±10 % |

Ordre des rues : relevé sur le tracé public du circuit (cyclingstage.com, `grand-prix-cycliste-de-montreal/2023/parcours.kml`, repris tel quel en 2024 et 2025) ; ses points ne servent qu'à guider le routeur, le tracé vient d'OpenStreetMap. Si l'épreuve change de circuit, il faut refaire les points de `tools/routes/montreal.mjs`.

**Écarts assumés** :

- **Une chaussée par route** : au pied de la côte, la voie Camillien-Houde (vers le haut) et le boulevard du Mont-Royal (au retour) sont deux chaussées côte à côte sur 50 m ; le carrefour du réseau est là où elles se séparent (le script le trouve : le dernier point de la côte à moins de 12 m du retour). Le retour vers la ligne refait l'aller à l'envers (à 16 m au plus de la vraie chaussée).
- **La ville, en partie** : le relief est celui du sol nu (LiDAR) ; les immeubles et le sol de ville sont posés par-dessus (voir « La ville » ci-dessous). Des voitures garées et du mobilier depuis le 24 décembre ; des carrefours et des ruelles depuis le même jour.

### Placement

- **Au sud de La Rive, tourné d'un quart de tour** (`turns: 1`) : l'ouest réel (le mont Royal) devient le sud, l'avenue du Parc file vers le nord, vers La Rive.
- **Route de Montréal** : une liaison inventée et plate de 1,1 km, de La Rive au demi-tour, dans l'axe de l'avenue du Parc. Au demi-tour, le parcours repart vers la ligne ; tout droit, on rentre à La Rive.
- **Abaissé** pour que le demi-tour soit à l'altitude de La Rive (8 m) : `datumM` ≈ 50 m.
- **Une région au sud**, entre l'Alpe (à l'ouest) et Mont-Tremblant (à l'est) : son relief s'installe entre z = 3 300 et 3 900 (`terrainFadeZ`), dans une bande d'est en ouest de x = −900 à 3 600 (`terrainFadeX` à quatre abscisses), qui s'efface avant les fondus de l'Alpe et de Mont-Tremblant. Relief réel (sans exagération) au sud de z = 3 800.
- Ambiance : celle des Érables (« Mont Royal · Fin d'été », l'épreuve se court en septembre).

### Données (`tools/routes/`)

- `montreal.mjs` → `montreal-data.ts` : le tour en trois tronçons OSRM, avec le cap de passage de chaque point (chaussées séparées de la voie Camillien-Houde et du chemin de la Côte-des-Neiges) : profil voiture, sauf de l'avenue Gatineau au boulevard Édouard-Montpetit (les avenues Maréchal et Decelles sont à sens unique pour les voitures) en profil vélo ; le profil vélo seul prend la piste du parc et le chemin de Ceinture de l'université. Carrefours aux rues où l'on entre (voie Camillien-Houde, chemin de la Côte-des-Neiges, boulevard Édouard-Montpetit). Ligne rééchantillonnée tous les 4 m, simplifiée à 1 m (virages de ville) ; altitudes **HRDEM** (lues à 2 m) tous les 20 m, profil lissé sur ±20 m (`montreal.ts`). Outils communs : `measured-roads.mjs`.
- Raccord aux carrefours : le réseau pose chaque route à plat sur 20 m au nœud ; dans une rampe, l'écart entre le profil mesuré et le nœud se reprend sur 120 m (`JOIN_M`), sinon le pied de la côte Camillien-Houde ferait une marche à 35 %.
- `montreal-terrain.mjs` → `src/assets/terrain/montreal.bin` : relief **MRDEM** tous les 50 m sur la boîte des routes élargie de 1,5 km (le mont Royal est petit et raide), et tous les 250 m sur 30 km de côté (l'île, plate, sous l'altitude 0 du monde).

**Crédits** : « Tracé © les contributeurs d'OpenStreetMap (ODbL) · relief Ressources naturelles Canada (Licence du gouvernement ouvert – Canada) ».

### La ville

Conception : [2026-12-17-montreal-ville-design.md](../superpowers/specs/2026-12-17-montreal-ville-design.md) (lot 1 sur trois).

- **Où** : les tronçons `'town'` des routes de `RealRegion.city` (tout le circuit et la liaison) ; la forêt reste sur la côte Camillien-Houde, en tronçon `'park'` du pied au sommet (même là où OpenStreetMap note un trottoir), et la ville se fond sur 200 m à ses deux bouts. `WorldLayout.urbanAt` donne la part de ville, pleine jusqu'à 90 m de la route, nulle à 160 m.
- **Décor** : plus de bosquets, de rochers ni d'herbes hautes ; quelques arbres de rue entre 10,5 et 17,5 m de l'axe (`urbanTreeChance`) ; le sol prend une teinte de trottoir.
- **Immeubles** : `tools/routes/montreal-buildings.mjs` → `montreal-buildings-data.ts` (chargé avec la vue 3D), à moins de 80 m d'une route, hors de la forêt ; `montreal-city.ts` les pose et fabrique les rangées de la liaison inventée. Depuis le 24 décembre ([conception](../superpowers/specs/2026-12-24-montreal-immeubles-design.md)) : `city-layout.ts` décide des pièces de chacun (plex coupé en logements de 6 à 9 m avec soubassement, corniche, portes, escalier extérieur et balcon ; grand immeuble à pilastres et entrée sous auvent ; pignon pour les seules maisons basses), `city-parts.ts` leur donne leur forme, `city-buildings.ts` les pose (un maillage instancié par sorte de pièce) ; portes, escaliers, balcons et jardins ne se dessinent qu'à moins de 220 m (`nearby-instances.ts`). Aucun immeuble à moins de 6,5 m de la route **du réseau** : le tracé lissé s'écarte du vrai de 10 à 20 m dans les lacets de la Polytechnique.
- **La rue** ([conception](../superpowers/specs/2026-12-24-montreal-rue-design.md), 24 décembre) : sur les tronçons de ville, depuis l'axe, chaussée (3,5 m), stationnement (5,6 m), bordure, trottoir (7,6 m), puis les jardins des plex reculés. `street-layout.ts` décide des objets, `street-parts.ts` leur donne leur forme, `city-streets.ts` les pose (à moins de 170 m du cycliste). Poteaux et lampadaires passent à 6,1 m ; ni parapet ni borne sur la chaussée dans ces rues.
- **Carrefours et ruelles** ([conception](../superpowers/specs/2026-12-24-montreal-carrefours-design.md), 24 décembre) : les rues transversales, leurs feux et leurs arrêts viennent d'OpenStreetMap (`tools/routes/montreal-junctions.mjs` → `montreal-junctions-data.ts`). `cross-streets.ts` dit où elles ouvrent les bords, `cross-ground.ts` dessine leur sol, `junction-items.ts` place feux, ARRÊT, barrières de course, voitures en attente et ce qui garnit les ruelles. **Les ruelles sont inventées**, dans les trous entre immeubles : les vraies passent derrière eux et n'atteignent pas le circuit.
- **Les signatures** ([conception](../superpowers/specs/2026-12-24-montreal-signatures-design.md), 24 décembre) : dépanneurs, cafés et restos relevés (`tools/routes/montreal-shops.mjs` → `montreal-shops-data.ts` : place et sorte, jamais le nom). `storefronts.ts` les met sur la façade la plus proche et ajoute des dépanneurs **inventés** au coin des rues (600 m entre eux) ; `city-dressing.ts` choisit les pignons des murales (**inventées**, quatre dessins dans `mural-parts.ts`, à 250 m au moins l'une de l'autre) ; `city-layout.ts` retire portes, escaliers et fenêtres devant eux. `terraces.ts` pose les terrasses (aucune en hiver) ; les panneaux de stationnement empilés sont un objet de la rue.
- **L'hiver** ([conception](../superpowers/specs/2026-12-24-montreal-hiver-design.md), 24 décembre ; de décembre à février seulement, **tout est inventé**) : `winter-street.ts` pose les bancs de neige le long des trottoirs (coupés aux débouchés), des déneigeuses sur la bande de stationnement et, plus rares, des chenillettes sur le trottoir, avant les voitures et le mobilier qui leur laissent la place ; `winter-parts.ts` leur donne leur forme. `city-layout.ts` accroche des guirlandes aux balcons et au-dessus de quelques portes, et plante des bonshommes de neige dans des jardins de plex.
- **Le jour de course** ([conception](../superpowers/specs/2026-12-24-montreal-jour-de-course-design.md), 24 décembre ; toute l'année, **tout est inventé**) : autour de l'arche d'arrivée (avenue du Parc, à 22 m du nœud), `race-day-layout.ts` place barrières, banderoles, public sur deux rangs, oriflammes, tentes et ligne à damier ; `race-day.ts` les pose, à moins de 450 m de la ligne. Le public est celui du vélodrome (`crowd.ts`). Dans la zone, ni voitures, ni mobilier, ni neige au bord, ni décor de Noël, ni arbre ; rien sur le revêtement du carrefour.
- **À savoir** : l'avenue du Parc a peu d'immeubles (une vingtaine) parce que ses abords sont réellement des parcs.

## Comment c'est construit

### Une région au vrai relief dans un monde inventé

- Données : [`alpe-dhuez.ts`](../../src/domain/course/courses/alpe-dhuez.ts) et [`tremblant.ts`](../../src/domain/course/courses/tremblant.ts) (nœuds, routes, parcours, région), ajoutées au monde des Érables, **en fin de liste** (le protocole désigne une route par son rang).
- `NetworkDef.regions` (`RealRegion[]`) : pour chacune, ses routes, la place des données mesurées (`origin`, quarts de tour `turns` : `regionToWorld`), l'altitude de référence, les fondus, les étages de végétation. L'Alpe est à l'ouest du pays inventé, Mont-Tremblant à l'est, Montréal au sud. Un fondu (`Fade` : `terrainFadeX`, `reliefFadeX`) va du pays inventé (première abscisse) au relief réel (seconde) : l'Alpe a la première plus grande que la seconde ; quatre abscisses font une bande (Montréal). `terrainFadeZ` et `reliefFadeZ`, facultatifs, font de même en z ; la part d'une région en (x, z) est le produit des deux (`WorldLayout.regionWeight`), et toutes les hauteurs à l'image se calculent en (x, z) (`y`, `reliefAt`, `ecoAlt`). Sans fondu en z, le calcul est celui d'avant, au bit près.
- Un parcours peut **reprendre une route en sens inverse** au milieu de sa boucle (`-id` dans `guide`, voir `guideSteps`) : un demi-tour demande une placette (`turnaround`) au nœud. C'est ce qui fait les trois demi-tours de Mont-Tremblant.
- **Carte** d'un parcours : cadrée sur le pays inventé et les routes de ce parcours (`frameOf`, `network-map.ts`) ; sans parcours choisi (la planche de la documentation), tout le monde.
- Règles par route (`EdgeDef`) : pente maximale (14 %), écart minimal (25 m : deux branches de lacet sont à 28 m au plus près), épingles numérotées, `datumM`.
- `NodeDef.turnaround` : placette de demi-tour ; le demi-tour s'ajoute aux autres routes du carrefour.
- `WorldLayout` : à l'ouest de x = −950, l'image passe en 500 m du relief ×1,6 au relief réel (`reliefAt`, la liaison y est à plat) ; le relief mesuré se fond dans le pays inventé entre x = −950 et −2 300 (`realWeight`). Les routes de l'Alpe ne soutiennent aucun versant inventé : les Érables gardent leur relief, sauf aux abords de la liaison, qui entaille la colline à l'ouest du Village.
- Horizon : la chaîne inventée entoure le pays inventé et s'efface du côté de l'Alpe, où `buildRealMountains` dessine la grille mesurée.
- Téléphérique : un ascenseur (`surface: 'lift'`, `lift.cable`) qui avance en plan, droit d'une tête de pylône à l'autre (`profile`). Image : [`cable-car.ts`](../../src/render/world/cable-car.ts) ; pas de mât au-dessus de 60 m, le câble franchit la vallée d'une portée. Depuis le 23 décembre 2026, la cabine céleste de l'ascenseur ([route-arc-en-ciel.md](route-arc-en-ciel.md)), en plus petit (2,5 m), sous un câble perlé de lumières : la galaxie tombe pendant le trajet, et la cabine traîne une queue de comète.
- Le mécanisme de mondes réunis (`RoadNetwork.join`, `WORLDS`) reste, pour une future route qui aurait son monde à elle.

### Les 21 virages

`numberedHairpins` sur le monde : la vue 3D repère les épingles sur le tracé (`findHairpins`, `src/domain/course/hairpins.ts`) et les numérote comme sur place, du 21 en bas au 1 en haut. Chaque panneau (`src/render/world/hairpin-signs.ts`) se dresse au sommet de son épingle, à l'extérieur, face à la chaussée, à 1,3 m du bord : « VIRAGE », le numéro, l'altitude du virage ; lisible des deux côtés, en montant comme en descendant. Tous les numéros sont sur une seule texture (deux appels de dessin pour les 21 panneaux). Le repérage se fait dans la vue 3D, chargée à la demande, et pas au lancement (budget).

Les vrais panneaux portent aussi les noms des vainqueurs d'étape au sommet ; ils n'y sont pas, faute d'une liste vérifiée virage par virage.

### Demi-tour

`uTurnPoint` (`src/domain/course/track.ts`) : une raquette, comme sur une placette. Écart à droite de 60°, tour d'un cercle de 6,9 m de rayon centré sur le bout de la route par la gauche, retour à droite sur la route en sens inverse ; le cap tourne sans à-coup. La boucle tient dans la plaque d'asphalte de 12 m posée sur chaque nœud.

### Rendu d'un monde réel

- `WorldLayout` : `base` (altitude posée au zéro de l'image : le plus bas du relief mesuré), `relief` du monde, `farAlt` = relief mesuré (`layeredHeightAt`, la grille fine puis la grossière, en fondu à son bord).
- Étages de végétation : `ecoAlt` cale le fond de vallée sur 0 et la limite des arbres sur celle des Érables (340 m) ; les seuils de `vegetation.ts`, du sol et des rochers s'appliquent tels quels. À l'Alpe : sapins à partir de 1 150 m environ, arbres qui se raréfient de 1 620 à 2 050 m.
- Horizon : `buildRealMountains` (`real-mountains.ts`) dessine la grille grossière à facettes à la place de la chaîne inventée des Érables, avec la règle de couleurs commune à tout le relief lointain (`mountain-tone.ts`) : les seuils sont des étages de végétation, donc roche vers 2 100 à 2 550 m et neige au-dessus de 2 930 m à l'Alpe.
- Les Érables ne changent pas : `base` 0, `ecoAlt` identité, même chaîne. Le passage à plusieurs régions redonne l'empreinte de `world-layout-golden.test.ts` au bit près sans Mont-Tremblant ; seul le plafond ci-dessous la change, loin des routes.
- **Coût de construction** : la grille du relief de fond cherche, pour chaque case, la route la plus proche et le versant le plus haut. Au cœur d'une région réelle, le versant inventé ne sert pas et la distance à la route n'est lue que jusqu'à quelques centaines de mètres : la recherche s'y arrête à 1 km (`NEAREST_CAP_M`). Sans cela, les kilomètres vides entre la 117 et le chemin Duplessis portaient la construction du relief de 0,9 à 10 s ; avec, 0,6 s (mesuré sous Node, poste de développement).

## Repères

Demande de Tom (1er décembre 2026) : des **repères qu'un cycliste qui connaît le parcours reconnaît**, et une **route qui change d'allure là où elle change en vrai** (à Tremblant, l'échangeur de la 117 doit faire sentir qu'on prend l'autoroute). Même règle que le tracé : rien d'inventé, tout vient d'OpenStreetMap, par un script qu'on peut relancer.

Livrés d'abord : **l'Alpe et Montréal** (2 décembre 2026), puis **Mont-Tremblant** le même jour.

### Ce qui est posé

| Route | Lieux (élément OSM) | Allure de la chaussée |
|---|---|---|
| Alpe d'Huez | Église Saint-Pierre de La Garde (way/219664661), **église Saint-Ferréol** au virage du même nom, celui des Hollandais (way/613776579), église Sainte-Anne de Huez (way/105756495), stèle des vainqueurs d'étape au sommet (node/13252297953) ; panneaux d'entrée de commune | Rues du Bourg, de **Huez** (30 km/h) et de la station |
| Mont-Tremblant | **Chapelle Saint-Bernard** au village piéton de la station (way/287955425, à 330 m du chemin des Voyageurs), **monument Ironman** (node/11860852248) et église de Saint-Jovite (node/2382543838), rue Saint-Jovite ; panneaux d'entrée verts sur la 117 (Mont-Tremblant → La Conception → Labelle) | 117 : bretelle à l'échangeur (220 → 600 m), **voie rapide** jusqu'à 22,6 km, bretelle de sortie à Labelle ; panneaux verts « 117 Nord · Labelle » et « 117 Sud · Mont-Tremblant ». Chemin Duplessis : route de campagne. Station, bas de la montée Ryan, centre de Saint-Jovite : rues de ville |
| Montréal | Monument George-Étienne-Cartier (way/143352036), **belvédère Camillien-Houde** (way/410948563), **croix du mont Royal** (node/1330276952), **oratoire Saint-Joseph** (relation/6275154), **pavillon Roger-Gaudry** et sa tour (way/4637289), Polytechnique (relation/17696790), pavillon Marie-Victorin (relation/34365) | Côte Camillien-Houde et chemin Remembrance : route de parc ; tout le reste : rues de ville |

L'église du virage, que le fichier de travail laissait entre « Notre-Dame-des-Neiges » et « Saint-Ferréol » : OSM la nomme Saint-Ferréol et place à côté le « virage de Saint-Ferréol » (node/1092674892) ; Notre-Dame-des-Neiges est l'église de la station.

Écartés : le lac aux Castors (les lacs ne sont pas dessinés), les cimetières (à plus de 450 m), le vélo fantôme de Clément Ouimet sur la côte Camillien-Houde (un mémorial de cycliste tué : pas un décor), l'enseigne « Université de Montréal » (absente d'OSM), les virages nommés de l'Alpe (les panneaux numérotés y sont déjà), les panneaux de commune à Montréal (tout le circuit est dans la ville ; Outremont n'en est qu'un arrondissement).

### Les lacs de Mont-Tremblant

`node tools/routes/tremblant-water.mjs` écrit `tremblant-water-data.ts` : les plans d'eau (`natural=water`, lacs et étangs ; pas les rivières) d'OpenStreetMap autour des routes, à moins de 1,6 km d'une route et de plus de 15 ha (4 ha à moins de 700 m), contour simplifié à 18 m (36 m au-delà de 100 ha). Le niveau est le quart le plus bas du relief MRDEM dans le lac (le modèle le montre plat). Un plan d'eau à moins de 25 m d'une route, ou qu'elle traverse, est écarté (les rivières et leurs ponts viendront à part).

15 lacs, dont le **lac Tremblant** (à 50 m de la montée Ryan, à droite en montant vers la 117), le **lac Duhamel** (le long de la 117, au 2e km) et le **lac Ouimet**. Dans le monde, ce sont des `WaterDef` ordinaires (grève, berge, eau) : seuls ceux qui tombent dans le relief tout réel (à l'est de x = 4 800) sont gardés. La surface d'un grand lac prend une maille plus large (20 000 mailles au plus par lac) ; la carte ne dessine que les lacs de son cadre. Poids au lancement : 3 Kio.

### Les ponts et les rivières de Mont-Tremblant

- **Ponts** : `landmarks.mjs` relève les voies OSM `bridge` qui portent chaque route de Mont-Tremblant (pas les passerelles ni pistes cyclables) : 6 ponts, dont le **pont Beauvallon** et le **pont de la Diable** sur la montée Ryan, trois sur la 117, un rue de Saint-Jovite. `Landmark` `bridge` (`from`, `to`, nom).
- **Rivières** : `tremblant-water.mjs` pose sous chaque pont le bout de rivière qui passe (le plan d'eau OSM franchi, découpé dans un carré de 440 m autour du pont ; à défaut, le cours d'eau élargi à sa largeur), au niveau du relief, au plus 4 m sous le tablier : la rivière du Diable trois fois, la rivière Rouge sur la 117. Deux ponts de la 117 n'ont pas d'eau dessous dans OSM. `WaterDef` `river` : rive nette, berge de 4 m ; la route n'y tient pas le sol (`groundAlt`), qui se creuse sous le tablier jusqu'à la culée (10 m au-delà de la berge). Le contrôle de cohérence n'exige pas de distance entre la route et une rivière, seulement que la route reste au-dessus de l'eau. La carte ne dessine pas ces bouts de rivière (une tache coupée net).
- **Rendu** (`bridges.ts`) : tablier de béton de 1,1 m sous la chaussée, parapets de 0,95 m de chaque côté, piles tous les 24 m là où le tablier domine le sol de plus de 1,5 m ; tronçons de 4 m inclinés comme la pente. Sur un pont et ses culées (12 m), les glissières laissent place au parapet.

### La montagne : pistes et remontées du mont Tremblant

`node tools/routes/tremblant-mountain.mjs` écrit `tremblant-mountain-data.ts` (chargé avec la vue 3D, pas au lancement) : les 116 pistes de ski (`piste:type=downhill`, tracé simplifié à 8 m, largeur OSM ou selon la difficulté, 20 à 35 m) et les 12 remontées (télécabines et télésièges, pas les tapis ni les tyroliennes), avec le rang de leurs pylônes (`aerialway=pylon`).

Rendu (`ski-area.ts`) : chaque piste est un ruban d'herbe pâle posé 1,6 m au-dessus du relief (le maillage est plus grossier loin de la route). Chaque remontée a une gare de bois à chaque bout, ses pylônes (ceux d'OSM, plus un tous les 180 m là où il n'y en a pas), deux brins de câble à 16 m (télécabine) ou 11 m (télésiège) du sol, des cabines rouges tous les 60 m ou des sièges tous les 28 m. Les cabines ne bougent pas. On les voit surtout au retour vers la station, la montagne à droite.

### Les bâtiments de Mont-Tremblant

`node tools/routes/tremblant-buildings.mjs` écrit `tremblant-buildings-data.ts` (chargé avec la vue 3D) : les bâtiments OSM à moins de 160 m d'une route (479 : 259 à Saint-Jovite, 108 le long de la montée Ryan, 42 à la station), chacun ramené au rectangle orienté d'aire minimale qui l'enveloppe, de 30 à 12 000 m², ses coins à plus de 7 m de l'axe de la route. Hauteur : `height`, ou `building:levels` × 3 m + 1, sinon 1,5 étage ; toit plat au-delà de 600 m² et pour les commerces, écoles, hôtels, immeubles ; couleur du toit d'OSM (`roof:colour`) quand elle y est.

Rendu (`real-buildings.ts`) : murs de bardage clair (blanc, crème, gris perle, jaune paille, bleu pâle, bois), toit de tôle à deux pans, faîte le long du grand côté, débord de 0,5 m, rouge, vert, gris, bleu ou tôle claire (tiré du lieu quand OSM ne dit rien, plus souvent gris ou rouge) ; dalle grise pour un toit plat. Les murs descendent sous le point le plus bas de l'emprise. Pas de bâtiment sur l'emprise d'un lieu (l'église de Saint-Jovite, la chapelle) ; le décor ne plante rien sur la leur.

### Les façades

Demande de Tom (25 décembre 2026). Spec : [2026-12-25-tremblant-batiments-design.md](../superpowers/specs/2026-12-25-tremblant-batiments-design.md). Les emprises, les hauteurs et les toits restent ceux relevés ; **les façades sont inventées**.

- Les pans de toit descendent jusqu'à l'égout du débord et se posent sur les murs ; les pignons sont de la couleur des murs.
- `tremblant-facades.ts` place les pièces : fenêtres à volets, planches de coin, soubassement ; pour les maisons, galerie face à la route, cheminée, lucarnes sur les grands toits ; sur les rues de village (façade à 22 m au plus, `tremblant-frontage.ts`), devantures et allée (sous la neige l'hiver).
- `tremblant-facade-parts.ts` les dessine (les devantures sont celles de Montréal). Un lot par sorte, tenu à moins de 220 m par `NearbyInstances` ; `NearField` ne les recoupe pas.

### Ce qui se pose sur le sol dessiné

Le terrain se dessine en trois finesses : 4 m près du cycliste, 16 m plus loin ou à l'écart des routes, et au-delà du rayon construit un relief lointain de 96 m, posé plus bas. Les maisons de Mont-Tremblant ne s'affichent que là où un morceau de terrain est construit (`grounded-instances.ts`) et leurs murs descendent sous le maillage de 16 m ; arbres et rochers se plantent d'après ce maillage (`coarse-ground.ts`), et aucun arbre au bord d'un lac là où il passe sous l'eau.

### La forêt d'automne des Laurentides

`RealRegion.fall` : part des feuillus en couleurs d'automne dans une région réelle (0,8 à Mont-Tremblant, comme le dit sa carte : « Laurentides · Automne »), fondue à sa lisière (`WorldLayout.fallAt`). Les feuillus y prennent les teintes des érables (rouge, orangé, jaune) ; les conifères restent verts et gardent leur part. Le pays inventé, l'Alpe et Montréal ne changent pas.

### Le bord de la route à Mont-Tremblant

`node tools/routes/tremblant-roadside.mjs` écrit `tremblant-roadside-data.ts` (chargé avec la vue 3D) ; `tremblant-roadside.ts` le pose :

- **Lignes à haute tension** (`power=line` à moins de 600 m) : 9 lignes, un pylône effilé de 28 m à chaque sommet, une console, trois conducteurs.
- **Le P'tit Train du Nord** (son nom, ou `railway=abandoned`, à moins de 500 m) : 19,8 km de piste en poussière de pierre de 3,6 m, posée sur le relief.
- **Limites de vitesse** : la `maxspeed` de la voie sous le tracé ; à chaque changement (tenu plus de 150 m), le panneau blanc « VITESSE MAXIMUM » dans chaque sens (la nouvelle limite devant, l'ancienne pour qui revient).
- **Arrêts et feux** sur le parcours (`highway=stop`, `traffic_signals` à moins de 10 m du tracé) : panneau rouge « ARRÊT » ou feu, dans chaque sens.
- **La chaussée d'en face de la 117** (les voies `trunk` à plus de 12 m de la nôtre) : 30 km d'asphalte à deux voies et ses lignes de rive, à côté de la voie où l'on roule.
- **Boîtes aux lettres** au bout des 28 entrées de terrain (`service`, `track`) de la montée Ryan, de la 117 et du chemin Duplessis (posées par la rue vivante, plus bas).
- **Tranchées de roc** de la voie rapide : là où le relief mesuré, à 18 m de l'axe, domine la chaussée de plus de 4 m, des blocs de roche grise au bord (sans donnée nouvelle ; peu nombreux, le relief MRDEM à 100 m lisse les tranchées).
- **Le jour de course** : 24 cônes autour de chacune des trois placettes de demi-tour, et une table de ravitaillement de chaque côté, 45 m avant. Leur place n'est pas relevée : les vrais ravitaillements de l'épreuve ne sont pas dans OSM.

Coût : la montée Ryan, déjà la plus chargée (874 appels de dessin, mesurés avant ces ajouts), en compte environ 1 100 avec les panneaux (un maillage chacun, pour son texte). À voir sur téléphone.

### La rue vivante de Mont-Tremblant

Demande de Tom (25 décembre 2026). Spec : [2026-12-25-tremblant-la-rue-design.md](../superpowers/specs/2026-12-25-tremblant-la-rue-design.md). Placement calculé d'après les tronçons, les bâtiments et les lacs ; **les objets sont inventés**, seules les boîtes des entrées relevées gardent leur vraie place.

- **Au village** (`tremblant-village.ts`, tronçons `town`) : bacs à fleurs au bord du trottoir (un petit sapin l'hiver), terrasses devant les bâtiments proches et au départ de la station (rentrées l'hiver), supports à vélos (à skis et planches l'hiver).
- **Sur les routes** (`tremblant-countryside.ts`, ni voie rapide ni bretelle pour les boîtes et le bois) : une boîte aux lettres à chaque entrée relevée et devant les maisons en retrait, des cordes de bois sous leur toit, des canots retournés là où un lac borde la route.
- `tremblant-spots.ts` refuse une place dans un bâtiment, un lac, un lieu, un décor de Noël, sur une chaussée ou sur un objet déjà posé. `tremblant-life.ts` fait un maillage instancié par sorte, dessiné à moins de 220 m, sans ombre portée ; le décor ne plante rien autour de ce qui sort du trottoir.

### Données : `tools/routes/landmarks.mjs`

`node tools/routes/landmarks.mjs` écrit `src/domain/course/courses/landmarks-data.ts` (outils : `landmarks-lib.mjs`, qui relit les tracés mesurés depuis leurs fichiers de données).

- **Sites** : chacun désigné à la main par son élément OSM (nom recoupé avec une source). Le script lit sa position (le nœud, ou le centre du chemin ou de la relation), la rattache à sa route (abscisse le long du tracé mesuré) et refuse au-delà de 420 m de la route.
- **Panneaux d'entrée** : les limites de communes (niveau administratif 8) autour de la route, lues une fois ; la commune de chaque point du tracé (tous les 25 m) se calcule sur place. À chaque changement, un panneau au nom de la commune où l'on entre, et l'autre au dos. Les lacets qui longent une limite la passent et repassent (le Bourg-d'Oisans et La Garde) : un passage de moins de 600 m ne compte pas.
- **Tronçons** (`stretch`) : la voie OSM la plus proche de chaque point du tracé (tous les 20 m), et une règle par route (`CHARACTER`) : `trunk` ou `motorway` → voie rapide, une bretelle → `ramp`, une rue à 50 km/h au plus → `town`, etc. Les chemins de service et sentiers croisés ne comptent pas ; un bout de moins de 100 m revient à ses voisins.
- Les réponses d'Overpass sont gardées sur disque (dossier temporaire) : le serveur public est souvent saturé, et une relance repart de là. Deux serveurs à tour de rôle (`maps.mail.ru`, puis `overpass-api.de`).
- Le fichier pèse peu (quelques dizaines de lignes) : il est chargé au lancement avec le réseau, parce que la carte et le profil de l'accueil montrent les lieux.

### Mécanisme

- `Landmark` (`network.ts`) a deux genres de plus : **`site`** (un lieu à sa vraie place `x`, `z`, rattaché à l'abscisse `s` de sa route, son nom, son `SiteModel`) et **`stretch`** (une `RoadCharacter` de `from` à `to` ; une voie rapide porte ses destinations pour les panneaux verts). `RoadNetwork.characterAt(route, s)` donne l'allure en un point.
- Chaque fichier de région pose ses repères (`placeLandmarks`, `real-landmarks.ts`) : sites tournés et déplacés comme le tracé, abscisses bornées à la route.
- **Chaussée** (`world.ts`) : le bas-côté sableux devient un accotement asphalté (voie rapide, bretelle), un trottoir surélevé (ville), du gravier (campagne) ou de la terre (parc) ; pas de ligne de rive en ville ni à la campagne. Tracé, largeur de chaussée, pentes et dénivelé ne bougent pas.
- **Bord de route** (`roadside.ts`) : glissières des deux côtés d'une voie rapide et de ses bretelles (à la place des piquets), panneaux verts tous les 5 km dans chaque sens (« Labelle 18 km », « Mont-Tremblant 7 km »), à la bretelle « 117 Nord ↗ Labelle » et « Sortie ↗ » ; en ville, poteaux de bois à droite et lampadaires à gauche. Les bornes kilométriques restent.
- **Lieux** (`real-sites.ts`) : un modèle à facettes par genre (église, chapelle, tour à gradins, pavillon, basilique à dôme de cuivre, croix de 31 m, belvédère à parapet, monument), façade vers la route ; trop près de la chaussée, il recule. Le décor ne plante rien sur son emprise. Panneau d'entrée : blanc bordé de rouge en France, vert au Québec, deux faces dos à dos.
- **Carte et profil** (`network-map.ts`) : un pictogramme par lieu sur le plan, un point sur le profil au premier passage, le nom au survol ; la voie rapide a un filet blanc au milieu.

## Reste à faire

- **Repères, à vérifier sur l'appareil** : l'image des rues et des lieux sur les cinq profils, et le temps de construction de la vue.
- **Mont-Tremblant**, repères suivants : la gare du P'tit Train du Nord à Saint-Jovite, la télécabine et le village piéton de la station, les deux chaussées de la montée Ryan.
- Mont-Tremblant, la montagne : les cabines immobiles ; les pistes sont des rubans d'herbe, pas encore une forêt où elles se découpent (voir la forêt d'automne).
- Repères suivants à Montréal : la foule et les barrières à l'arrivée.
- Repères déjà vérifiés pour les routes à venir (à rattacher à leur élément OSM avec le même script) :
  - **Route des Crêtes** : Cap Canaille (394 m, office de tourisme de Cassis), falaises Soubeyranes au-dessus de l'Anse de l'Arène ; le sémaphore reste à vérifier ; « Grande Tête » introuvable.
  - **Red Rock Canyon** : Calico Hills (Calico I et II), Sandstone Quarry (2,5 miles après le départ), Keystone Thrust (la roche grise sur la rouge) ; Ice Box Canyon, Pine Creek, Willow Spring à préciser ; « Red Rock Overlook » introuvable, le BLM cite High Point Overlook.

- **À vérifier sur l'appareil** (vu seulement sur des captures sous Chrome, poste de développement) : l'image sur les cinq profils, la durée de construction de la vue (tout le monde, Alpe comprise, se construit désormais d'un coup), la fluidité, et la descente en téléphérique en mouvement (la cabine y dépasse 100 m/s).
- Noms des vainqueurs sur les panneaux (avec une source vérifiée), bâtiments du Bourg et de la station.
- **Mont-Tremblant**, à vérifier sur l'appareil (vu seulement sur des captures sous Chrome, poste de développement) : l'image, la construction de la vue (le monde fait désormais 28 km d'est en ouest) et la fluidité sur les cinq profils. Puis : le village piéton de la station, les deux chaussées de la 117, le vrai retour de Saint-Jovite par la rue Demontigny.
- **Montréal**, à vérifier sur l'appareil (vu seulement sur des captures sous Chrome, poste de développement) : l'image et la fluidité sur les cinq profils. Puis : les carrefours, les voitures et le mobilier de la ville (lots 2 et 3), la croix et le belvédère du mont Royal, le stade de l'université, le fleuve, une chaussée par sens au pied de la côte, la foule et les barrières de l'arrivée.
- Route des Crêtes, puis Red Rock Canyon (données déjà prêtes dans le brouillon, hors dépôt) : même chaîne d'outils.
