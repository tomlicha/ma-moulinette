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

## Lancement : le garage (4 décembre 2026)

Build de production, Chrome sans fenêtre, WebGPU, Intel UHD 630, cache vide, sans réseau. Le garage mettait environ 8,5 s à paraître ; après correction, 2,9 à 3,9 s (un passage à 6,3 s sur machine chargée). Trois causes :

- **Tout le code du monde partait avec le garage** (596 Kio) pour la seule couleur de maillot d'un ami : un module partagé avec le garage n'importe rien qui tire le monde. Vérifier la taille des morceaux après un nouvel import depuis `render/riders/`.
- **Portrait du coureur et construction du monde en même temps que le garage** : ils attendent désormais sa première image.
- **Rendre puis copier un canevas sans `compileAsync`** : la copie attend la compilation du GPU et fige la page (1,2 à 3,4 s pour le portrait).

**Un moteur three.js détruit reste en mémoire** (r186) : il reste abonné à la table d'éclairage partagée. Détruire par `releasable` (`render/core/release.ts`).

## Ce qui reste à faire, par gain attendu

1. **Les parois elles-mêmes (Alpe d'Huez).** Là où la roche couvre l'écran, `cliffRock` calcule jusqu'à huit bruits `mx_noise_*` par pixel. Pistes : les lire dans la texture précalculée (`tiledNoise`, qui ne se lit pas dans une branche `If` et ne connaît que le plan (x, z) : une paroi verticale demande une autre projection). Vérifier à l'œil les parois et les lacets.
2. **Gels en roulant.** Après les deux corrections : p99 de 650 ms à Montréal, 560 ms à l'Alpe, 220 à 250 ms sur le Col. À Tremblant, passé de 1 s à 135 ms avec la correction 2 (un seul passage, à confirmer). Pendant un gel, le fil principal attend le processus graphique du navigateur (`getCurrentTexture`, `submit`, `createCommandEncoder`, `writeBuffer`). Cause inconnue.
3. **Téléphone** (à vérifier sur le Pixel 9) : le cycliste (88 000 triangles, dessiné trois fois), les villages (220 000 triangles, animés, hors du `NearField`), les routes (270 000 triangles), et le temps processeur de three.js.

## Règles à suivre (chacune vient d'une mesure)

### Dessin et ordre

- **Un maillage qui couvre tout le réseau a un rang de dessin explicite** (`renderOrder`). three.js classe les objets sur le centre de leur sphère englobante : pour un tel maillage, il est à des kilomètres, parfois derrière la caméra. Le relief lointain (129 000 triangles) passait alors pour le plus proche, coloriait tout le sol en premier (33 ms à Montréal) et le vrai sol recoloriait par-dessus. Constantes : `BACKDROP_RENDER_ORDER`, `GROUND_PLANE_RENDER_ORDER` (`render/world/terrain.ts`).
- **Un nouvel itinéraire agrandit le réseau et déplace le centre** de tous ces maillages : un défaut d'ordre peut apparaître sur un parcours qu'on n'a pas touché, et ne se voir que dans un sens.

### Pixels (le poste principal sur un GPU intégré)

- **Pas de bruit calculé au pixel** (`mx_noise_*`) sur une grande surface : le lire dans la texture précalculée (`render/core/noise-texture.ts`). Pour les prés, nuages et asphalte : ~1/3 de l'image sur Intel, 33 → 46 images par seconde et compilation 15,7 → 7,6 s (2/12).
- **Un matériau coûteux ne sert que là où il se voit, triangle par triangle.** Une branche `If` ne suffit pas : un rendu logiciel exécute les deux côtés, et ce qui est hors de la branche est payé partout. D'où un matériau sans roche hors des vraies montagnes (28/11), puis, le 4/12, partout où elle ne peut pas paraître : le processeur range les triangles de chaque morceau en deux groupes (`groupByRock`), d'après les bornes des bruits du matériau (`rockFreeNy`, `WALL_MARK_MIN`, à côté du matériau dans `render/core/shade.ts`). Image identique ; à Tremblant, 22 triangles sur 47 000 autour du départ pouvaient montrer de la roche. Coût : un appel de dessin de plus par morceau mixte (une cinquantaine au pied des parois de l'Alpe).
- **Tout nouvel effet qui ne se voit que par endroits** (neige, eau, boue) suit la même règle, et ses bornes se calculent à partir des mêmes constantes que son shader.
- **Rien ne se redessine hors champ** : l'écran géant du vélodrome, redessiné deux fois par seconde même invisible, figeait une image sur deux sur Intel (28/11).

### Objets, appels de dessin, processeur

- **Tout décor fixe passe par `NearField`** (`render/world/near-field.ts`) : un lot d'instances couvrant tout le réseau est dessiné en entier partout, ombres comprises. À Tremblant, 884 → 280 appels (3/12).
- **Un panneau, un matériau, un appel de dessin** (3/12).
- **Les lots d'instances restent sur le GPU** (`keepInstancesOnGpu`) : sinon three.js r186 renvoie à chaque dessin les matrices des lots de moins de 1 024 instances, 35 à 40 % du temps processeur (3/12).
- **Les positions de la scène se calculent une fois par image**, pas une fois par passe (`renderWithSingleMatrixPass`) : sur Pixel 9, ce calcul pesait environ 35 % du processeur.
- **Viser les appels de dessin avant les triangles.**
- **Les morceaux de relief gardent chacun leur maillage** : réunis dans un `BatchedMesh`, chaque remplacement figeait l'image de 100 à 600 ms sur Intel. Gain en WebGL2 seulement, compilation doublée.

### Résolution

- La résolution dynamique ne descend pas sous 1 pixel par point : plus bas, l'image est floue sur téléphone (3/12).

## Mesuré et écarté (ne pas refaire sans élément nouveau)

| Essai | Résultat |
|---|---|
| Flou du HUD | environ 1,5 ms |
| Ombres en 1024, sans PCF, sans MSAA | 1 à 3 ms, image dégradée |
| Route découpée en tuiles | rien |
| Silhouette allégée du cycliste pour les ombres | 0 à 3 %, dans le bruit de mesure |
| Gels « tous les 16 m » imputés à la mise à jour du sol et du décor | fausse piste : la couper réduisait surtout ce qu'il y avait à dessiner |
| Montréal lent à cause de son décor, des ombres, du processeur ou de WebGPU | non : passes d'ombre 0,5 ms, même lenteur en WebGL2, processeur en attente |

## Méthode

### Le banc

`tools/perf/` fait rouler la vraie `RideView` dans Chrome sans fenêtre, sans synchronisation verticale. Serveur de dev lancé, puis :

```bash
PORT=5199 node tools/perf/run-bench.mjs "course=montreal&from=100&speed=0&seconds=10" 1 1920 960
```

| Besoin | Paramètre |
|---|---|
| Mesure ordinaire en roulant | `course=…&seconds=60` |
| À l'arrêt à un endroit | `speed=0&from=<mètres>` |
| **Temps de chaque passe et des gros dessins sur la puce graphique** | `gpu=1&from=<mètres>` (WebGPU) |
| Appels de dessin, triangles, envois au GPU par partie du monde | `draws=1` |
| Fonctions du moteur pendant les images de plus de 100 ms | `hitches=1` |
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

- **La première mesure après un démarrage ou une modification est fausse** (Vite réoptimise) : la jeter.
- **Masquer des parties ou changer un réglage en cours de page donne des chiffres instables ou muets** (4/12 : environ 60 ms quel que soit l'objet masqué). Ne pas conclure d'un masquage seul ; l'horodatage des passes tranche.
- Sur un portable à deux cartes, Windows donne au navigateur la puce intégrée. `GPU=high` mesure l'autre. Le coureur peut forcer la carte dédiée : Paramètres → Système → Affichage → Graphiques.
- Un `+` dans la requête du banc devient un espace : séparer les listes par des virgules.
- Sous Git Bash, `timeout` peut laisser tourner le banc (node et Chrome), qui fausse les mesures suivantes : vérifier les processus après une interruption.
- D'autres travaux sur la même machine faussent les mesures : alterner les variantes sur plusieurs tours.
- **Un même code donne parfois deux régimes** : 60 s en roulant sur le Col, 39 ou 46 images par seconde ; à l'arrêt à 3 km, de 39 à 47 (appels de dessin différents à la dernière image). Au moins trois tours alternés avant de conclure à un écart de quelques images.
- Sur Pixel 9 : `navigator.gpu` existe mais `requestAdapter()` rend `null` (WebGL2) ; environ 40 images par seconde à froid, 28 après quelques minutes (chauffe).

## Avant de livrer un nouvel itinéraire

- [ ] Mesuré à l'arrêt à plusieurs endroits et en roulant, à côté du Col, dans les deux sens de la caméra.
- [ ] Les autres itinéraires remesurés : le réseau a grandi.
- [ ] Tout maillage couvrant le réseau a son rang de dessin ; tout décor fixe passe par `NearField`.
- [ ] Aucun bruit calculé au pixel sur une grande surface.
- [ ] Résultats ajoutés au tableau d'état ci-dessus.
