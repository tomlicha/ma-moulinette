# Les cartes : classement et première correction, l'Alpe d'Huez (6 décembre 2026)

Base : `main` à `7c8b437` (garage #146 et tapis #148 fusionnés). Machine : Intel UHD 630 (le GPU que choisit Chrome ; une NVIDIA T1000 est aussi présente et non utilisée), Chrome sans fenêtre, WebGPU, qualité haute, 1920 × 960, sans synchronisation verticale. Outil : `tools/perf/survey.mjs` (une mesure à l'arrêt par point, première mesure jetée).

## 1. Classement des sept cartes

Cinq points par carte (2, 20, 40, 60 et 80 % de la longueur), 8 s à l'arrêt chacun. Images par seconde.

| Carte | Pire point | Médiane | Appels de dessin (médiane) | Remarque |
|---|---|---|---|---|
| GP de Montréal | 32,6 | 35 | 174 | 1er passage ; **2e passage : 45,5**, l'ordre avec l'Alpe s'inverse |
| Alpe d'Huez | 32,3 | 38 | 189 | **pire sur trois tours alternés** (voir ci-dessous) |
| Mont-Tremblant | 36,9 | 43,5 | 196 | |
| Col des Érables | 34,2 | 44,4 | 206 | témoin sans roche |
| Vélodrome | 38,7 | 45,1 | 221 | |
| Route arc-en-ciel | 34,4 | 45,7 | 138 | |
| La Rive | 42,1 | 46,1 | 230 | |

Montréal et l'Alpe sont indiscernables au premier passage. Trois tours alternés sur quatre points (2, 20, 60 et 80 %) départagent : le point le plus lent de la carte, c'est **l'Alpe à 5,9 km (29,5 à 30,8 i/s)**, devant le Col à 12,8 km (34), Montréal (37 à 46) et le reste de l'Alpe (35 à 47). L'Alpe est donc la carte à corriger en premier.

Au lancement, toutes les cartes mettent 10 à 19 s (serveur de dev) jusqu'à la première image, dont 6 à 13 s de compilation : non traité (voir « À faire »).

## 2. Cause à l'Alpe d'Huez

Hypothèse du suivi des performances : les bruits de la roche (`cliffRock`, huit `mx_noise_*` par pixel) coûtent le plus aux endroits où la roche remplit l'écran.

**Preuve, par suppression.** Un interrupteur temporaire (retiré) coupait les bruits un par un. Mesures avec tous les programmes préparés (`pret=1`), trois tours alternés, p50 par image :

| Point | Référence | Sans les 4 bruits | Sans aucune roche | À 960 × 480 (¼ des pixels) |
|---|---|---|---|---|
| 0,6 km | 31 ms | 26,5 | 25,4 | 17 |
| 5,9 km | 34 | 25 | 23 | 17 |
| 23,4 km | 32 | 28 | 27 | 16,5 |

Par bruit, à 5,9 km : lisière (`edge`, 3 bruits) 4 ms, déformation des bancs (`warp`) 2,5 ms, `wobble` 0,8 ms, `stain` 0,8 ms ; tous ensemble 9 ms. Les bruits sont donc le premier poste de l'image sur les pixels de roche. Le reste (17 ms même à un quart des pixels) est un coût fixe, voir « À faire ».

Piège rencontré : sans `pret=1`, la préparation des programmes finit pendant la mesure, et le même point donne 132 à 244 appels de dessin et des temps bimodaux (14 ou 30 ms). Toute mesure à l'arrêt se fait avec `pret=1`.

## 3. Correction

Les bruits de la roche sont lus dans un **cube de bruit précalculé** (texture 3D 64³, un octet par texel, période 16 mailles, `cubeNoise` dans `render/core/noise-texture.ts`, cuit par tranches avant la première image par `bakeCubeSlices` dans `perlin.ts`) au lieu d'être recalculés au pixel. Un cube, parce que `tiledNoise` (plan x, z) ne varie pas avec la hauteur et rayerait les parois verticales. Les lectures sont hors de toute branche `If` (les branches de distance sont devenues des fondus multipliés).

Même fonction de bruit (celle de MaterialX copiée en JS), décalée par bruit pour qu'ils restent indépendants. Test : le cube redonne `perlin` aux texels sans repli, par tranches comme d'un bloc, et se raccorde bord à bord.

## 4. Résultats (main contre branche, tours alternés, `pret=1`, p50 en ms)

| Point | main | branche |
|---|---|---|
| Alpe 0,6 km | 31,3 | 26,4 · 25,1 |
| Alpe 5,9 km | 33,1 · 34,0 | 24,7 · 24,9 · 25,4 · 30,9 |
| Alpe 23,4 km | 31,4 | 28,1 · 28,3 |
| Col 3,2 km (témoin) | 24,2 · 24,1 | 24,0 · 24,0 |
| Montréal 2,5 km (témoin) | 25,5 · 25,2 | 25,6 · 25,3 |

Les témoins ne bougent pas ; l'Alpe gagne 3 à 9 ms par image, de 10 à 30 %. Un passage à 5,9 km donne 30,9 (même régime lent que dans les mesures précédentes) : l'écart reste net mais pas constant. **WebGL2** à 5,9 km : 28,2 → 39,5 i/s. Lancement : première image et compilation inchangées, à la dispersion près (10,3 à 11,5 s contre 10,9 à 11,5 s).

**Images** (captures `SHOT`, WebGPU à 0,6 et 5,9 km, WebGL2 à 5,9 km) : roche, bancs, lisières et lacets de même nature. 2 % à 5 % des pixels diffèrent : lisière un peu déplacée (bruit tiré ailleurs, trilinéaire à 4 texels par maille), position des bancs, et les jambes du cycliste (phase du pédalage, sans rapport).

**Non mesuré** : carte NVIDIA, Mac, vrai Pixel 9, iPhone, iPad ; Tremblant et Alpe en roulant ; les parois vues de très près dans les lacets (à regarder sur l'appareil).

## 5. À faire, par gain attendu

1. **Coût fixe de 17 ms à l'Alpe** même à un quart des pixels (cause non cherchée) : sommets, ombres, 150 à 360 appels de dessin. À 23,4 km, 362 appels et 28 ms après correction : chercher avec `draws=1` et `ablate=1`.
2. **Il reste 3 à 4 ms de roche** à 23,4 km et 2 ms ailleurs : bancs (`strata`, 4 `hash`), `fwidth`, demi-ton de la lisière. À réexaminer après le point 1.
3. **Montréal** (carte suivante à analyser) : 32,6 au pire à 2 % de la longueur, 367 appels à 10 km. Mesurer avec `pret=1` et `AT` autour de 0,02 et 0,8.
4. **Lancement de toutes les cartes** : 6 à 13 s de compilation, 10 à 19 s jusqu'à la première image en dev ; mesurer sur le paquet de production (`tools/perf/garage-load.mjs` en donne le principe).
5. **Tremblant** : le 95e centile monte à 47 ms à 80 % (gels en roulant, cause inconnue, voir `docs/performance.md`).
6. Revérifier sur un vrai téléphone et en WebKit (non mesurés).

## Outils et pièges

- `PORT=<p> node tools/perf/survey.mjs [fichier.json] [secondes] [largeur] [hauteur] [requête en plus]` ; `ONLY=alpe-dhuez,col` limite, `AT=0.02,0.6` choisit les points.
- Pour comparer à `main`, un second dossier de travail (`git worktree add ../zwift-2-cartes-base origin/main --detach`, `node_modules` en jonction) avec son propre `vite --port`, et alterner les deux ports. Les deux premiers passages d'un serveur neuf échouent (Vite réoptimise) : les jeter.
- Ne pas lancer deux bancs en même temps, ni du travail lourd pendant une mesure : le démarrage passe de 7 à 26 s de compilation.
