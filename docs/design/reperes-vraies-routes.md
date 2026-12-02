# Repères des vraies routes : fichier de travail

Document de travail, ouvert le 1er décembre 2026 à la demande de Tom. Rien n'est codé. À fusionner dans [vraies-routes.md](vraies-routes.md) quand les repères sont livrés.

## La demande

Sur les vraies routes (Alpe d'Huez, Mont-Tremblant, Montréal, puis Route des Crêtes et Red Rock Canyon) :

1. Ajouter des **repères symboliques qui existent dans l'environnement réel**.
2. En mettre **assez de forts** pour qu'un cycliste qui connaît le parcours s'y repère.
3. Faire **changer l'allure de la route** là où elle change en vrai. Exemple de Tom : à Tremblant, quand le parcours prend l'échangeur de l'autoroute 117, la route doit faire sentir qu'on prend l'autoroute.

Exemples de Tom pour Montréal : les universités dans la côte de la Polytechnique, le belvédère dans la montée.

## État de la vérification

Légende : **confirmé** = trouvé dans une source citée ; **à vérifier** = connaissance générale, à recouper avec OpenStreetMap (Overpass) avant de le poser. On ne pose aucun repère sans coordonnées vérifiées.

## Mécanisme proposé

`Landmark` ([network.ts](../../src/domain/course/network.ts)) ne sait poser que des objets ponctuels : arche, Marie, Richard, clôture, bosquet. Deux types à ajouter :

- **`site`** : un bâtiment ou un monument à côté de la route, à une abscisse `s`, d'un côté donné, avec son nom et son modèle (église, tour, croix, belvédère, arche, panneau de ville). Même famille que les lieux de [places.ts](../../src/render/world/places.ts) (`Kit`, `sign`).
- **`stretch`** : un caractère de route sur un intervalle d'abscisses (`from`, `to`) : `highway`, `ramp`, `village`, `forest`, `country`. Le rendu change la chaussée : largeur, lignes, accotement, glissières, panneaux, bornes. Pose dans [roadside.ts](../../src/render/world/roadside.ts) (piquets, bornes, parapets, panneaux de pente y sont déjà) et dans le matériau de la route.

Les deux s'affichent aussi sur la carte et le profil (comme les arches dans [network-map.ts](../../src/domain/course/network-map.ts)).

Contraintes :
- Tracé, longueur, pentes et dénivelé ne bougent pas : on habille la chaussée existante.
- Une chaussée par route (écart déjà assumé) : pas de terre-plein central, une glissière et un accotement.
- Poids de lancement : les repères des routes réelles se chargent avec la vue 3D, pas au lancement.
- Un repère est identifié par sa route et son abscisse. Les routes mesurées gardent leurs ids.

## Alpe d'Huez

| Repère | Où | Statut |
|---|---|---|
| 21 panneaux de virage | déjà en place | confirmé : créés pour les JO de Grenoble de 1968, chacun porte le nom d'un vainqueur d'étape |
| Église de Huez | virage 7, sur un court replat | confirmé qu'elle existe ; nom incertain (Notre-Dame-des-Neiges ou Saint-Ferréol selon les sources) |
| Virage des Hollandais | virage 7 (virage 8 selon une source française) | confirmé, orange, foule |
| Village de Huez | à peu près à mi-pente | confirmé |
| Ligne d'arrivée à la station | sommet | à vérifier |
| Mémorial Pantani ou Coppi | – | aucun mémorial trouvé : ne pas en poser |

À faire : trancher le virage de l'église (7 ou 8) et son nom avec un relevé OSM (`amenity=place_of_worship` près du tracé).

## Montréal (GP Cycliste)

| Route | Repère | Statut |
|---|---|---|
| Avenue du Parc, départ et arrivée | Monument George-Étienne-Cartier et son parc ; barrières, foule, arche d'arrivée | à vérifier |
| Avenue du Parc, montée | Pente boisée du parc | à vérifier |
| Côte Camillien-Houde, au pied | Entrée du parc du Mont-Royal | à vérifier |
| Côte Camillien-Houde, en montée | Lac aux Castors, en contrebas | à vérifier |
| Côte Camillien-Houde, au sommet | **Belvédère Camillien-Houde** (terrasse, parapet, foule d'animation) | confirmé : la carte officielle 2025 le marque comme zone d'animation |
| Chemin Remembrance, descente | **Croix du mont Royal** | à vérifier |
| Chemin de la Côte-des-Neiges | **Cimetière Notre-Dame-des-Neiges**, **Oratoire Saint-Joseph** (dôme) | à vérifier |
| Côte de la Polytechnique | **Pavillon Roger-Gaudry** (tour), **Université de Montréal** | à vérifier |
| Côte de la Polytechnique | **École Polytechnique** | à vérifier |
| Côte de la Polytechnique | Pavillon Marie-Victorin, enseigne « Université de Montréal » en haut de la rampe | à vérifier |
| Avenue Pagnuelo | Rues résidentielles d'Outremont, érables d'alignement | à vérifier |

Confirmé aussi : la côte Camillien-Houde (1,8 km à 8 % selon une source) et la côte de la Polytechnique (780 m à 6 %, dont 200 m à 11 %). Le circuit varie selon les années (2026 : redessiné, 13,4 km, 16 tours selon une source) : le nôtre reste celui de 2023-2025.

Tronçons : parc (sous-bois), université (rue de campus), Outremont (rue résidentielle).

## Mont-Tremblant 70.3

| Route | Repère | Statut |
|---|---|---|
| Station, départ et arrivée | **Village piéton**, façades colorées | à vérifier |
| Station | **Chapelle Saint-Bernard** | à vérifier |
| Station | **Gondole du Panoramique**, mont Tremblant (875 m) en fond | à vérifier |
| Station | **Arche IRONMAN**, zone de transition, barrières, foule | à vérifier |
| Chemin des Voyageurs | Entrée de la station, boutiques | à vérifier |
| Montée Ryan | Forêt, chaussées séparées | confirmé : forêt et montagnes (aperçu 2019) ; route fermée à la course (liste 2025) |
| Échangeur de la 117 | **Bretelle**, panneaux verts, glissières | à construire : le passage à l'autoroute demandé par Tom |
| Route 117 | Accotement, bornes, panneaux « Labelle » ; vue sur la rivière Rouge depuis les ponts | à vérifier |
| Labelle, demi-tour | Panneau de ville, cône de demi-tour | confirmé : le demi-tour de Labelle existe, avec un point de coupure |
| Saint-Jovite | **Église de Saint-Jovite**, rue principale | à vérifier |
| Saint-Jovite | Voie du **P'tit Train du Nord**, gare | à vérifier |
| Chemin Duplessis | Fermes, clôtures, lacs entrevus (les lacs ne sont pas dessinés) | à vérifier |
| Lac-Supérieur, demi-tour | **Église de Lac-Supérieur**, panneau de village | à vérifier |

Confirmé aussi : le parcours de 90 km a un balisage permanent ; à Saint-Jovite, légère montée à l'entrée et faux plat descendant à la sortie (guide 2013). La sortie du demi-tour de Labelle a pu être déplacée d'environ 500 m selon un guide : à revoir si on place le panneau.

Tronçons :
- **Station** : pavés ou bordures colorées dans le village.
- **Montée Ryan** : double chaussée, terre-plein boisé.
- **117 (autoroute)** : chaussée plus large, ligne de rive blanche et ligne centrale pointillée, glissières, accotement, panneau vert tous les 5 km (« Labelle 18 », « Labelle 12 »), bornes kilométriques, décor plus ouvert près de la route. La bretelle, au début de la 117, porte le panneau « 117 Nord · Labelle » avec la flèche de sortie, une glissière à droite et un îlot de gazon entre la montée Ryan et la bretelle. Même habillage, en sens inverse, à la sortie vers Saint-Jovite et au retour.
- **Saint-Jovite** : rue de ville, trottoirs, poteaux.
- **Duplessis** : route de campagne sans ligne de rive, accotement gravelé.

## Route des Crêtes (Cassis, La Ciotat), à venir

| Repère | Statut |
|---|---|
| Cap Canaille, falaise maritime | confirmé ; hauteur variable selon les sources (363, 394 ou 399 m) : prendre 394 m, valeur de l'office de tourisme de Cassis |
| Falaises Soubeyranes, au-dessus de l'Anse de l'Arène | confirmé |
| Sémaphore, belvédère | un seul commentaire anecdotique : à vérifier |
| Grande Tête | introuvable : ne pas poser |

La route (D141) fait environ 15 km et est fermée aux voitures le dimanche (à vérifier chaque année).

## Red Rock Canyon, à venir

| Repère | Statut |
|---|---|
| Calico Hills, Calico I et II | confirmé |
| Sandstone Quarry (2,5 miles après le départ, carrière du début du XXe siècle) | confirmé |
| Keystone Thrust (roche grise poussée sur de la roche rouge, sur 13 miles de falaise) | confirmé ; les 13 miles sont la longueur de la faille, pas celle de la route |
| Ice Box Canyon, Pine Creek, Willow Spring | cités par le BLM ; détails à vérifier |
| « Red Rock Overlook » | introuvable : le BLM cite High Point Overlook |

Réservation d'entrée obligatoire de 8 h à 17 h du 1er octobre au 31 mai (à vérifier).

## Ordre de travail

1. Créer un worktree sur une nouvelle branche depuis `main` (le dossier est partagé avec d'autres sessions).
2. Construire le mécanisme `site` et `stretch`, et poser la 117 de Tremblant en premier.
3. Script `tools/routes/landmarks.mjs` : interroge OSM (Overpass) autour de chaque tracé, garde les coordonnées vérifiables et les rattache à une abscisse. Chaque nom est recoupé avec une source avant d'être gardé.
4. Poser les repères de Montréal, puis de l'Alpe, puis de Tremblant (reste).
5. Tests sur les cinq profils (`desktop`, `mac`, `pixel9`, `iphone13`, `ipad`), entrée dans `src/domain/whatsnew/catalog/`.
6. Reporter les repères dans [vraies-routes.md](vraies-routes.md) et supprimer ce fichier.

## Sources

- [Tour Magazin, Alpe d'Huez, reine des virages](https://www.tour-magazin.de/fr/professionnel-cyclisme/tour-de-france/alpe-d-huez-la-reine-des-virages-dans-les-alpes/)
- [BikeRadar, Alpe d'Huez en chiffres](https://www.bikeradar.com/news/alpe-d-huez-tour-de-france-in-numbers)
- [Bike Magazin, les 21 virages](https://www.bike-magazin.de/en/tours/france/the-alps-mountain-passes-a-tour-de-france-pass-without-cars-the-legendary-21-hairpin-bends-of-alpe-d-huez/)
- [Road.cc, Alpe d'Huez](https://road.cc/feature/why-alpe-dhuez-is-the-tour-de-frances-most-iconic-climb-even-if-it-isnt-the-best)
- [Carte officielle du GP de Montréal 2025](https://gpcqm.ca/wp-content/uploads/2025/08/11165903/GPC-11938-CarteGPC-2025_MTL-EN_VF-1.pdf)
- [Cyclingstage, GP Montréal 2025](https://www.cyclingstage.com/grand-prix-de-montreal-2025/route-gpm-2025/)
- [Purple Patch, aperçu 70.3 Mont-Tremblant 2019](https://www.purplepatchfitness.com/course-previews/2019/6/6/mfm9cjgcgbmt5v1kd8knx6rjc2mlf1)
- [Slowtwitch, guide Ironman Mt Tremblant](https://slowtwitch.com/news/ironman-mt-tremblant-guide/)
- [Parc national des Calanques, Cap Canaille](https://calanques-parcnational.fr/en/cape-canaille)
- [Office de tourisme de Cassis, Cap Canaille et les Crêtes](https://www.ot-cassis.com/en/explore/cap-canaille-and-the-cretes/)
- [Office de tourisme de Marseille, route des Crêtes](https://www.marseille-tourisme.com/en/discover-marseille/nature/hiking/from-marseille-to-la-ciotat-by-the-route-des-cretes-marseille-en-2971503/)
- [BLM, Red Rock Canyon NCA](https://www.blm.gov/programs/national-conservation-lands/nevada/red-Rock-Canyon)
- [BLM, Scenic Drive](https://blm.gov/sites/default/files/documents/Red%20Rock%20Canyon%20Scenic%20Drive%20Overview_0.pdf)
