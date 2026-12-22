# Du garage à la sortie : la préparation du monde (22 décembre 2026)

Suite de l'audit mobile du [19 décembre](../2026-12-19/perf-mobile.md) (PR #227), dont le premier axe était : **environ 47 s d'à-coups derrière le garage, à chaque visite, avec des gels jusqu'à 1,9 s**. Mesures sur `main` `6cd553f`, puis sur la branche qui corrige. Ordinateur portable i7-9750H (Intel UHD 630 et NVIDIA T1000), Chrome 159, build de production servi en brotli, décor de Noël actif (date du jour).

## En bref

| | Avant | Après |
|---|---|---|
| Plus longue tâche pendant la préparation (processeur ralenti ×4) | 1,66 · 1,88 · 2,30 s | **0,57 · 0,63 s** |
| Tâches de plus de 500 ms | 9 · 9 · 10 | **1 · 1** |
| Tâches de plus de 200 ms | 17 · 17 · 21 | 8 · 10 |
| Images de plus de 100 ms | 76 · 129 · 99 | 69 · 66 |
| Pire image | 1,68 · 1,90 · 2,30 s | **0,67 s** |
| Plus longue tranche de `buildWorldSteps` (ordinateur, sans ralentissement) | 242 ms (le plus long gel du décor) | **50 ms** |
| `nearestRoad` (par appel) | 4,45 µs | **1,74 µs** (×2,5) |
| `groundY` (par appel) | 6,73 µs | **3,78 µs** (×1,8) |
| Terrain et décor en roulant (`world.update`, 4 km, 3 tours alternés) | 1 831 · 1 846 · 1 798 ms | 1 709 · 1 679 · 1 726 ms (−6 %) |
| Garage à l'écran, premier chargement | 2,6 à 3,8 s | 2,65 s (inchangé) |
| Durée totale de la préparation (garage → `ride:rest`, ×4) | 76 à 100 s | 77 à 84 s : le calcul est le même, mieux découpé |

Ce que ça change à l'usage : les gels de plus d'une demi-seconde derrière le garage disparaissent ; le garage reste fluide un peu plus souvent pendant que le monde se construit. Ce que ça ne change pas : la préparation dure toujours aussi longtemps (le travail est le même), et le 99ᵉ centile des images reste à 117 ms : des tranches de quelques dizaines de millisecondes s'enchaînent encore, sans plus aucun gel d'une demi-seconde. Les passages avant et après sont peu nombreux (3 et 2) et varient d'un passage à l'autre : lire les gels les plus longs, pas les moyennes.

## Méthode

- **Reproduire un téléphone sur l'ordinateur.** `tools/perf/garage-world-load.mjs` ouvre le build de production, cache vide, ralentit le processeur de la page (`Emulation.setCPUThrottlingRate`, ×4) et relève les repères `ride:*`, les tâches longues et l'écart entre images, du garage à la porte ouverte. À ×4, le gel le plus long vaut 1,7 à 2,3 s : l'ordre de grandeur des 1,9 s vus sur le Pixel 9, et le découpage du travail par phase est le même (`layout → world` : 22 s contre 25 s).
- **Nommer chaque gel.** `PROFILE=1 LONG=<ms>` ajoute un profil du processeur et liste, pour chaque tâche longue, les fonctions qui l'ont remplie. Les durées d'un profil sont gonflées par l'échantillonnage : on s'en sert pour *nommer* le coupable, pas pour chiffrer.
- **Chiffrer sans navigateur.** `tools/perf/world-steps.test.ts` déroule `buildWorldSteps` à la main et chronomètre chaque tranche entre deux `yield` (`WORLD_STEPS='25 christmas winter'`) ; `WORLD_RIDE=4000` chronomètre `world.update` le long de la plus longue route. `tools/perf/world-bench.ts` (Node) chronomètre `nearestRoad`, `groundY` et `christmasLayout` et en rend une empreinte : une optimisation ne doit pas la changer.
- Le serveur `tools/audit/serve.mjs` garde la version compressée de chaque fichier en mémoire : le relancer après chaque build, sinon il sert l'ancienne page. Il veut un chemin Windows natif (`C:\…`), pas `C:/…`.

## Les coupables

À ×4 sans profileur, tranche la plus longue par étape, avant correction :

| Étape | Tranche | Cause | Correction |
|---|---|---|---|
| Vélodrome et festivités (`buildPlaces`) | 2,3 s | un seul bloc de 340 lignes, puis un autre de 600 | `buildVelodromeSteps` et `buildFestivitiesSteps` : un `yield` par section ; `softenNormalsSteps` par paquets de sommets |
| `christmasLayout` | 1,8 s (avec `hairpinSigns`, dans la même tranche) | une boucle sur tout le réseau | `christmasLayoutSteps` : un `yield` par carrefour et par route |
| `compileAsync` (`computeBoundingSphere`) | 0,95 s | les sphères englobantes de toute la scène, d'un bloc | `boundsSteps`, juste avant `compileAsync` |
| `buildSkyRoad` | 0,93 s | `ribbonMerged` sur toutes les routes du ciel | `buildSkyRoadSteps` : un `yield` par route |
| `buildWater` | 0,86 s | `waterAt` sur toute la grille du lac | `buildWaterSteps` : un `yield` par rangée |
| `buildMountains`, `buildRealMountains` | 0,66 s | boucles sur la couronne et sur la grille | `…Steps`, un `yield` par groupe de rangées |
| `buildRoad` | 0,58 s | dix `ribbon(...)` d'un bloc | `ribbonSteps` : un `yield` par route |
| `buildTremblantRoadside` | 0,62 s | `drape` sur toutes les lignes | `drape` en générateur |
| `compileRest` (`programSamples`) | 0,6 s | parcours de toute la scène | `programSampleSteps` |

Le découpage ne change aucun résultat : les mêmes appels dans le même ordre, avec des points de reprise en plus. `buildVelodrome`, `buildFestivities` et `christmasLayout` gardent leur forme synchrone (aperçu, tests, outils) par `drain`.

### `nearestRoad`

Le profil désigne `nearestRoad` (premier temps propre) et ses appelants `groundY` / `groundAlt`, partagés par le terrain, le décor et la génération en roulant. Chaque case de 80 m testait tous les segments de sa couronne de 7 × 7 cases, coins hors de portée compris. Elle ne garde plus que les segments dont la boîte est à moins de `ROAD_INFLUENCE_M` d'elle : les autres étaient déjà écartés par `d2 >= r2`, donc **le résultat est le même au bit près** (empreintes de `tools/perf/world-bench.ts` identiques avant et après, et test d'empreinte `world-layout-golden`).

## Reste à faire

1. ~~**`prime → compile`**~~ : fait (PR suivante) : six maillages jamais écartés du champ dont `compileAsync` calculait la sphère d'un bloc ; 588 → 197 ms (×4). Premier rendu complet `warm` : fait aussi (ombres en tranches de 25 maillages, ≈ 600 → 245 ms ×4), voir `docs/performance.md`.
2. ~~**`layout → world`** : tranches de 300 à 330 ms (×4)~~ : coupées en chemin dans `buildRoadside`, `christmasLayoutSteps` et `buildChristmas` (et quelques autres, voir `docs/performance.md`) ; plus longue tâche après le garage 266 ms (×4).
3. ~~**Régulateur de résolution**~~ : fait, voir `docs/performance.md` (« Le régulateur ne baisse plus la netteté quand le processeur limite »). À confirmer sur le Pixel 9.
4. **Appels de dessin en roulant** (≈ 250) : le plus gros poste, inchangé.
5. **Pas de nouvelle mesure sur un vrai téléphone** : le ralentissement ×4 imite le processeur, pas la puce graphique ni la chauffe. À refaire sur le Pixel 9 avec la méthode du 19 décembre.

## Limites

- Ordinateur ralenti, pas un téléphone : le Pixel 9 est un ordre de grandeur ×4 à ×5, non vérifié sur appareil.
- Sortie mesurée à l'écran (`run-bench`, 74 i/s plafonnés par l'écran dans les deux versions, mêmes appels de dessin) : aucune régression visible ; le gain en roulant est dans le processeur (−6 % de `world.update`), pas dans le taux d'images d'un ordinateur.
- iPhone, iPad et Mac non mesurés ; les scénarios de bout en bout (cinq profils) sont joués par la CI de la PR, pas en local.
