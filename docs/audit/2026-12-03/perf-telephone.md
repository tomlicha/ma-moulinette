# Ralentissements, gels et image floue sur téléphone (3 décembre 2026)

Signalé par Tom sur son Pixel 9, surtout sur l'itinéraire de Mont-Tremblant : ralentissements, gels et « mauvaise résolution ». L'enquête a montré que la cause principale touche **tout le réseau**, pas seulement le décor de Tremblant ajouté la veille (PR #106 et #111) : Tremblant l'aggrave.

## Méthode

Banc de la sortie (`tools/perf/`, vraie `RideView`, Chrome sans fenêtre) en profil des écrans tactiles (`quality=low`), à 915 × 412 (Pixel 9 en paysage), sur l'Intel UHD 630 de la machine de Tom (témoin de GPU modeste ; le Pixel 9 n'était pas branché). Trois modes ajoutés au banc pour l'occasion :

- `draws=1` : appels de dessin, triangles et instances d'une image moyenne, par partie du monde et par passe (vue, ombres), et les tampons renvoyés au GPU à chaque image ;
- `hitches=1` : pour chaque image de plus de 100 ms, les fonctions du moteur où le temps est passé ;
- `SHOT=fichier.png` (variable d'environnement de `run-bench.mjs`) : l'image de fin de passage.

Les mesures sur cette machine sont bruitées (d'autres sessions tournent) : refaire deux passages, et jeter le premier après un démarrage ou une modification (Vite réoptimise).

## Constats

### 1. Le mobilier du bord de route était dessiné en entier, partout, à chaque image

Piquets, bornes, parapets, glissières, poteaux, clôtures, et à Tremblant pylônes, rochers des tranchées, maisons, boîtes aux lettres, cônes : chaque sorte d'objet était **un lot d'instances couvrant tout le réseau**, avec `frustumCulled = false`. Il était donc dessiné en entier à chaque image, où que l'on roule, et une fois de plus dans chacune des **deux cascades d'ombre** pour ceux qui portent une ombre.

Recensement, départ du parcours par défaut, profil mobile : **bord de route = 650 000 triangles et ~250 appels de dessin** ; décor de Tremblant = 136 000 triangles et ~250 appels, **alors qu'on roulait à des dizaines de kilomètres de Tremblant**. Total : 2,4 millions de triangles, ~750 appels.

### 2. Un panneau coûtait six appels de dessin

`sign()` (`render/world/places.ts`) posait un matériau par face de la boîte (`[plain × 4, dessin × 2]`) : six appels par panneau, plus son mât, pour des centaines de panneaux (pente, carrefours, vitesse, arrêt, panneaux verts…), visibles jusqu'à 20 km (portée de la caméra, brume légère).

### 3. three.js renvoyait les matrices des petits lots au GPU à chaque dessin

Cause trouvée dans three.js r186 : un lot de moins de 1 024 instances (256 en WebGL2) range ses matrices dans un **tampon d'uniformes**, et un tampon d'uniformes est renvoyé au GPU à chaque dessin (`Buffer.update()` répond toujours `true`). Jusqu'à 64 Kio par lot, par passe, par image. Arbres, rochers, mobilier en sont presque tous : `writeBuffer` prenait **35 à 40 % du temps processeur** de l'image.

### 4. La résolution dynamique descendait jusqu'à 0,75 pixel par point

Le régulateur de résolution (`ResolutionGovernor`) baisse la densité quand les images tardent. Son plancher était 0,75 : sur un Pixel 9 (2,6 pixels physiques par point), moins d'un tiers de la définition en largeur, d'où l'image floue. Les gels (constats 1 à 3) le faisaient descendre, et une densité abandonnée reste interdite 5 minutes.

### 5. Ce qui pèse encore (non corrigé ici)

- **Le cycliste** : ~88 000 triangles (corps 49 000), dessiné trois fois (vue + deux cascades) : ~264 000 triangles par image. Une silhouette allégée pour les ombres, ou un modèle plus léger sur mobile, ferait gagner.
- **Villages et lieux** (`places`) : ~220 000 triangles, ~90 appels ; animés (`places.update`), donc pas confiés au `NearField`. À recouper de la même façon, en gardant l'animation.
- **Routes** (270 000 triangles) et relief proche (160 à 190 000) : non étudiés.
- **Gels restants** sur Tremblant : 9 images de plus de 100 ms sur 40 s de route (33 avant), hors du moteur de rendu (quelques ms dedans) : fin de la construction du relief en tâche de fond et ramasse-miettes, surtout dans les 8 premières secondes. À profiler sur le téléphone.
- `compileAsync` ne prépare que ce que la caméra voit au départ : un objet d'un matériau nouveau qui apparaît plus loin se prépare au premier coup d'œil (un gel court). Peu observé après les corrections.

## Corrections (PR « Téléphone : image nette et fluide »)

| Correction | Fichier |
|---|---|
| `NearField` : chaque lot du mobilier fixe recoupé par cases de 250 m avec sa vraie sphère englobante (la caméra et les cascades d'ombre écartent ce qu'elles ne voient pas) ; masqué au-delà du rayon du décor (480 m mobile, 800 m ordinateur) pour le petit mobilier et les panneaux, du relief détaillé (800 / 1 200 m) pour maisons, pylônes, ponts, arches et domaine skiable. Les grands maillages (rubans de chaussée, pistes de ski) restent toujours affichés. | `render/world/near-field.ts`, `world.ts` |
| Un panneau = un matériau, un appel de dessin (les tranches lisent le coin uni du dessin). | `render/world/places.ts` |
| Les lots d'instances prennent le chemin des attributs d'instance, renvoyés seulement quand ils changent (les squelettes animés gardent le leur). | `render/core/renderer.ts` (`keepInstancesOnGpu`) |
| Plancher de la résolution dynamique : 1 pixel par point. | `render/core/resolution-governor.ts` |

## Mesures (Intel UHD 630, profil mobile, 915 × 412)

| | Avant | Après |
|---|---|---|
| Parcours par défaut : images par seconde | 34,6 | 48 à 75 (selon la charge de la machine) |
| Parcours par défaut : appels de dessin / triangles | 852 / 2,4 M | 175–200 / 1,35 M |
| Tremblant : images par seconde | 20 à 27 | 41 à 46 |
| Tremblant : p95 de la durée d'image | 67 à 96 ms | 39 à 49 ms |
| Tremblant : appels de dessin | 884–916 | 277–293 |
| Tremblant : images de plus de 100 ms sur 40 s | 33 | 9 |
| `writeBuffer` dans le profil processeur | 35–40 % | ~25 %, et plus rien dans les passes d'ombre |

Repli WebGL2 vérifié (45 i/s sur Tremblant, sans erreur). Le rendu a été contrôlé à l'œil (maisons, poteaux, glissières, remontées et pistes présents).

**À vérifier sur le Pixel 9** : le GPU Mali du Tensor G4 n'a pas le même profil que l'Intel ; le gain sur le processeur (appels de dessin, envois au GPU) devrait s'y retrouver, celui sur les triangles aussi.
