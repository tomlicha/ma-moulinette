# Performances de la vue 3D

Fichier vivant : tout ce que les enquêtes ont appris sur la fluidité, pour en faire profiter les autres itinéraires. **À relire avant de toucher au rendu ou d'ajouter un parcours, à compléter après chaque enquête.** Les mesures détaillées et datées restent dans [docs/audit/](audit/README.md).

## État par itinéraire (4 décembre 2026)

Banc de la sortie, Intel UHD 630 (témoin de GPU modeste), Chrome sans fenêtre, WebGPU, qualité haute, 1920 × 960, images par seconde. Les mesures bougent de quelques images d'un passage à l'autre.

| Itinéraire | À l'arrêt à 100 m : avant → après le 4/12 | 60 s en roulant : avant → après | Sol sans roche (essai, non livré), à l'arrêt |
|---|---|---|---|
| GP de Montréal | 17 → 38 | 15 → 28 | 42 |
| Mont-Tremblant | 21 → 23 | 17 → 19 | 41 |
| Alpe d'Huez | 21 → 22 | non mesuré | 51 |
| Col des Érables (témoin) | 49 → 50 | 38 → 40 | 46 |
| La Rive | 47 → 50 | non mesuré | non mesuré |

Montréal, 30 s en roulant : WebGL2 en 1920 × 960, 16 → 29 ; profil des écrans tactiles (`quality=low`, 915 × 412, toujours sur l'Intel), 46 → 66. Sur la carte NVIDIA T1000 du même ordinateur, 124 → 175.

## Ce qui reste à faire, par gain attendu

1. **Le sol des vraies routes (Tremblant, Alpe, et le reste de Montréal).** Dans une région réelle, relief proche et lointain prennent le matériau « à roche » (`cliffGround`, `render/core/shade.ts`), qui calcule des bruits `mx_noise_*` **à chaque pixel**, même sur un pré plat sans aucune paroi. Un seul morceau proche de 3 000 triangles coûte 17 à 19 ms. Essai : tout le sol avec le matériau sans roche, au même point : Tremblant 23 → 41, Alpe 20 → 51 ; à l'Alpe à 100 m, où aucune paroi n'est en vue, image quasi identique. Pistes : lire ces bruits dans la texture précalculée (`tiledNoise`, qui ne se lit pas dans une branche `If`), ou ne donner le matériau à roche qu'aux morceaux qui ont une paroi ou une pente au-dessus du seuil. Vérifier à l'œil les parois de l'Alpe.
2. **Gels d'environ 1 s en roulant.** Après le correctif du 4/12 : p99 de 775 ms à Montréal, près de 1 s à Tremblant, 230 ms sur le Col. Pendant un gel, le fil principal attend le processus graphique du navigateur (`getCurrentTexture`, `submit`, `createCommandEncoder`, `writeBuffer`). Cause inconnue.
3. **Le relief lointain, même dessiné en dernier**, coûte encore environ 6 ms à Montréal (matériau à roche, grande surface) : la piste 1 devrait en reprendre une partie.
4. **Téléphone** (à vérifier sur le Pixel 9) : le cycliste (88 000 triangles, dessiné trois fois), les villages (220 000 triangles, animés, hors du `NearField`), les routes (270 000 triangles), et le temps processeur de three.js.

## Règles à suivre (chacune vient d'une mesure)

### Dessin et ordre

- **Un maillage qui couvre tout le réseau a un rang de dessin explicite** (`renderOrder`). three.js classe les objets sur le centre de leur sphère englobante : pour un tel maillage, il est à des kilomètres, parfois derrière la caméra. Le relief lointain (129 000 triangles) passait alors pour le plus proche, coloriait tout le sol en premier (33 ms à Montréal) et le vrai sol recoloriait par-dessus. Constantes : `BACKDROP_RENDER_ORDER`, `GROUND_PLANE_RENDER_ORDER` (`render/world/terrain.ts`).
- **Un nouvel itinéraire agrandit le réseau et déplace le centre** de tous ces maillages : un défaut d'ordre peut apparaître sur un parcours qu'on n'a pas touché, et ne se voir que dans un sens.

### Pixels (le poste principal sur un GPU intégré)

- **Pas de bruit calculé au pixel** (`mx_noise_*`) sur une grande surface : le lire dans la texture précalculée (`render/core/noise-texture.ts`). Pour les prés, nuages et asphalte : ~1/3 de l'image sur Intel, 33 → 46 images par seconde et compilation 15,7 → 7,6 s (2/12).
- **Un matériau coûteux ne sert que là où il se voit.** Une branche `If` ne suffit pas : un rendu logiciel exécute les deux côtés, et ce qui est hors de la branche est payé partout. D'où un matériau sans roche hors des vraies montagnes (28/11).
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
- Sur Pixel 9 : `navigator.gpu` existe mais `requestAdapter()` rend `null` (WebGL2) ; environ 40 images par seconde à froid, 28 après quelques minutes (chauffe).

## Avant de livrer un nouvel itinéraire

- [ ] Mesuré à l'arrêt à plusieurs endroits et en roulant, à côté du Col, dans les deux sens de la caméra.
- [ ] Les autres itinéraires remesurés : le réseau a grandi.
- [ ] Tout maillage couvrant le réseau a son rang de dessin ; tout décor fixe passe par `NearField`.
- [ ] Aucun bruit calculé au pixel sur une grande surface.
- [ ] Résultats ajoutés au tableau d'état ci-dessus.
