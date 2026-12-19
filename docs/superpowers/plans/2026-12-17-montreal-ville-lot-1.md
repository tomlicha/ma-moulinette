# Montréal, une vraie ville — lot 1 : immeubles et fin des arbres — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** Sur les tronçons urbains du circuit de Montréal, remplacer prés et bosquets par des immeubles réels (OpenStreetMap), un sol de ville et quelques arbres de rue ; la montée Camillien-Houde garde sa forêt.

**Architecture :** Le réseau dit déjà où l'on est en ville : `RoadCharacter` `'town'` / `'park'` par tronçon (`landmarks-data.ts`, `RoadNetwork.characterAt`). Une région réelle déclare `city` ; `WorldLayout.urbanAt(x, z, hit)` donne la part de ville (0 à 1) ; le décor (arbres, rochers, herbes) et la couleur du sol s'en servent. Un script relève les immeubles (même chaîne que Mont-Tremblant) ; un module de domaine les place dans le monde et fabrique les rangées de la liaison inventée ; `city-buildings.ts` les dessine en instances groupées (murs, bandes de fenêtres, toits).

**Tech Stack :** TypeScript, three.js `three/webgpu`, Vitest, Node (`tools/routes`, Overpass), Playwright (`tools/e2e`, 5 profils).

**Spec :** `docs/superpowers/specs/2026-12-17-montreal-ville-design.md` (section « Lot 1 »). Écart assumé avec la spec : elle désignait les routes urbaines par leur identifiant ; le plan s'appuie sur les tronçons `'town'`/`'park'` qui existent déjà, ce qui rend la montée Camillien-Houde « forêt » (0 à 2 980 m) et son sommet (2 980 à 3 454 m) « ville », comme les données le disent.

## Global Constraints

- Couches `shared < domain < infra < app < ui, render` (ESLint) ; rien dans `main.ts` ; un test à côté de chaque module ; pas de DOM en test.
- Tests depuis PowerShell : `Set-Location C:\Users\Tom\projects\zwift-2-montreal-ville; npx vitest run <chemin>` (cache : ajouter `--experimental.fsModuleCache=false` pour le catalogue des nouveautés).
- **Alpe, Mont-Tremblant et les Érables ne changent pas d'un bit** : `world-layout-golden.test.ts` et `real-buildings.test.ts` restent verts, sans toucher à leurs attentes. Le mot `'town'` existe aussi chez eux : la ville ne s'applique qu'aux routes que `RealRegion.city` désigne.
- **Budget de lancement saturé** : les données d'immeubles (`montreal-buildings-data.ts`) ne sont importées que par `src/render/` (chargé avec la vue 3D) ; `npm run budget` doit passer inchangé.
- Appels de dessin : instances groupées, **au plus un maillage par forme** (murs, bandes, dalles, pignons), jamais un objet par immeuble. Tout ce qui est posé loin passe par `GroundedInstances` (le sol lointain est plus bas que le relief exact).
- Valeurs de la spec : immeubles jusqu'à ~60 m de l'axe ; arbres de rue isolés, en alignement ; fondu ville ↔ forêt le long de la route, pas de coupure nette ; Camillien-Houde à 0 de ville dans son tronçon `'park'`.
- Tests e2e sur cinq profils (desktop, mac, pixel9, iphone13 844 × 390 plein écran, ipad) : scénario étendu dans le même changement ; la CI les joue, pas de e2e en local. Une PR vers `main` à la fin (jamais vers la branche courante).
- Nouveautés : une seule entrée « Montréal devient une ville », ajoutée ici, modifiée aux lots 2 et 3.
- Les identifiants de route : `montreal-parc`, `montreal-camillien`, `montreal-polytechnique`, `montreal-pagnuelo`, `montreal-parc-bas`, `montreal-liaison`.

## Review Focus

- Un immeuble ou une rangée de la liaison **sur la chaussée ou à moins de `ROAD_HALF + 2` d'une route** (y compris la route d'en face : l'avenue du Parc passe deux fois) : test dans Task 4 et Task 5.
- Le fondu ville ↔ forêt **saute** (Camillien-Houde, 0 à 200 m et 2 780 à 2 980 m) : test de monotonie dans Task 1.
- La **liaison** n'a aucune donnée mesurée : sans stretch `'town'` ni rangées, elle reste un pré nu entre deux villes — tests Task 1 et Task 4.
- Les **arbres de rue** envahissent la chaussée ou les façades : test de `urbanTreeChance` dans Task 2.
- **Mont-Tremblant et l'Alpe** voient leur décor changer parce que leurs tronçons sont aussi `'town'` : test `urbanAt = 0` dans Task 1.

---

### Task 1 : La part de ville (`RealRegion.city`, `WorldLayout.urbanAt`)

**Files:**
- Modify: `src/domain/course/network.ts` (type `RealRegion`, ~l. 209-250)
- Modify: `src/domain/course/courses/montreal.ts` (`MONTREAL_REGION`, `MONTREAL_LANDMARKS`)
- Modify: `src/render/world/world-layout.ts` (après `fallAt`, ~l. 551)
- Test: `src/render/world/world-layout-urban.test.ts` (nouveau)

**Interfaces:**
- Produces : `RealRegion.city?: { edges: readonly string[]; fadeM: number }` — routes du réseau (mesurées ou non) où `'town'` veut dire ville, et longueur du fondu côté forêt, en m.
- Produces : `WorldLayout.hasCity: boolean` ; `WorldLayout.urbanAt(x: number, z: number, hit: RoadHit): number` — `hit` est le résultat de `nearestRoad(x, z)` ; renvoie 0 à 1.
- Produces : `export const URBAN_FULL_M = 90` et `URBAN_GONE_M = ROAD_INFLUENCE_M` (160) dans `world-layout.ts` : écart latéral jusqu'où la ville est pleine, puis où elle est tombée à 0.

- [ ] **Step 1 : Écrire les tests** dans `world-layout-urban.test.ts` (`new WorldLayout(COL_DES_ERABLES)` ; pour un point d'une route à l'abscisse `s` : `layout.network.edges.get(id)!.pointAt(s)` puis `layout.nearestRoad(p.x, p.z)`) :
  - `urbanAt` = 1 sur `montreal-parc` à s = 300, sur `montreal-pagnuelo` à s = 1 500, sur `montreal-camillien` à s = 3 200 et sur `montreal-liaison` à s = 500.
  - = 0 sur `montreal-camillien` à s = 1 500 (forêt).
  - = 0 sur les tronçons `'town'` de l'Alpe (`alpe-d211` ou l'identifiant du réseau, à lire dans `alpe-dhuez.ts`, s = 100) et de Mont-Tremblant (`tremblant-station`, s = 100), et sur une route des Érables.
  - **Fondu** : sur `montreal-camillien`, la suite `urbanAt` aux s = 0, 50, 100, 150, 200, 250 est décroissante (au sens large), vaut 1 en 0 et 0 à partir de `fadeM` (200) ; même chose en sens inverse de 2 980 à 2 780.
  - **Écart latéral** : à 60 m de l'axe de `montreal-parc` (point décalé par `sideOf(headingAt(s))`), valeur 1 ; à 150 m, strictement entre 0 et 1 ; à 170 m (hors de portée, `hit.dist === Infinity`), 0.
- [ ] **Step 2 : Lancer** `npx vitest run src/render/world/world-layout-urban.test.ts` — attendu : échec (`urbanAt` n'existe pas).
- [ ] **Step 3 : Ajouter `RealRegion.city`** (commentaire d'usage en français) et le renseigner dans `MONTREAL_REGION` : `city: { edges: ['montreal-parc', 'montreal-camillien', 'montreal-polytechnique', 'montreal-pagnuelo', 'montreal-parc-bas', 'montreal-liaison'], fadeM: 200 }`.
- [ ] **Step 4 : Donner un tronçon `'town'` à la liaison** : dans `MONTREAL_LANDMARKS`, ajouter `{ kind: 'stretch', edge: ID.liaison, from: 0, to: 2000, character: 'town' }` (la liaison fait ~1,1 km ; `to` large est sans effet au-delà de la route). Vérifier que `roadside.ts` (boucle l. ~128, bornée par `e.lengthM`) ne pose rien hors de la route, et que les poteaux de rue de la liaison apparaissent : c'est voulu.
- [ ] **Step 5 : Implémenter `urbanAt`** dans `world-layout.ts`. Règle : sans `city` pour la route la plus proche (`this.edges[hit.edge].id` absent de toutes les `city.edges`) → 0. Sinon `along` : si `network.characterAt(id, hit.s) === 'town'` → 1 ; si `'park'` → `1 - smoothstep(0, fadeM, d)` où `d` est la distance de `hit.s` au bord le plus proche de son tronçon `'park'` (début et fin du tronçon, bords d'arête compris) ; autre allure ou aucune → 0. Résultat : `along * (1 - smoothstep(URBAN_FULL_M, URBAN_GONE_M, hit.dist))`. `hasCity` : une région porte `city`. Pour rester rapide (appelé par sommet et par essai d'arbre), mettre en cache par rang d'arête les tronçons `'park'` et le drapeau « ville », comme `groves`.
- [ ] **Step 6 : Relancer** le test, puis `npx vitest run src/render/world/world-layout.test.ts src/render/world/world-layout-golden.test.ts src/domain/course/courses/montreal.test.ts` — attendu : tout passe (le golden ne bouge pas).
- [ ] **Step 7 : Commit** `git commit -m "Montréal : part de ville par tronçon (RealRegion.city, urbanAt), liaison en ville"` (fichiers : les quatre ci-dessus).

---

### Task 2 : Moins d'arbres, un sol de ville

**Files:**
- Modify: `src/render/world/vegetation.ts`
- Modify: `src/render/world/decor.ts` (`generate`, ~l. 280-380 : arbres, rochers, herbes, fleurs)
- Modify: `src/render/world/terrain.ts` (`groundColor`, ~l. 42)
- Modify: `src/render/core/palette.ts` (une teinte `pavement`)
- Test: `src/render/world/vegetation.test.ts`

**Interfaces:**
- Consumes : `WorldLayout.urbanAt`, `hasCity` (Task 1).
- Produces : `export const STREET_TREE_CHANCE = 0.05` et `export function urbanTreeChance(chance: number, urban: number, roadDist: number): number` — la chance d'un arbre en (x, z) une fois la ville prise en compte : `chance * (1 - urban)` plus, entre `ROAD_HALF + 7` et `ROAD_HALF + 14` de l'axe seulement, `urban * STREET_TREE_CHANCE`.

- [ ] **Step 1 : Tests** (`vegetation.test.ts`, `describe('arbres de rue')`) : `urbanTreeChance(0.8, 0, 20)` = 0,8 (pas de ville, rien ne change) ; `urbanTreeChance(0.8, 1, 40)` = 0 (au-delà de `ROAD_HALF + 14`) ; `urbanTreeChance(0.8, 1, ROAD_HALF + 10)` = `STREET_TREE_CHANCE` ; `urbanTreeChance(0.8, 1, ROAD_HALF + 5)` = 0 (jamais plus près que le décor ne plante) ; `urbanTreeChance(0.8, 0.5, 100)` = 0,4 ; la valeur ne dépasse jamais `chance` quand `urban` = 0.
- [ ] **Step 2 : Lancer** `npx vitest run src/render/world/vegetation.test.ts` — attendu : échec.
- [ ] **Step 3 : Implémenter `urbanTreeChance`** dans `vegetation.ts`.
- [ ] **Step 4 : Décor.** Dans `Decor.generate`, calculer `urban = layout.hasCity ? layout.urbanAt(x, z, scratch) : 0` juste après `groundY` (le `scratch` y est déjà rempli par `nearestRoad`) ; la probabilité d'arbre passe par `urbanTreeChance(…, urban, dist)` ; les rochers et les touffes/fleurs sont sautés quand `rand() < urban`. Sans `hasCity` (Érables, Alpe, Tremblant), aucun calcul de plus ni de différence de séquence aléatoire : ne tirer aucun `rand()` de plus hors ville.
- [ ] **Step 5 : Sol.** `PALETTE.pavement` : gris chaud de trottoir (~`0x8d8a84`). Dans `groundColor`, sur le modèle du bloc « feuilles tombées » : `if (layout.hasCity && layout.roadDistanceAt(x, z) < 160) { const u = layout.urbanAt(x, z, layout.nearestRoad(x, z, litter)); if (u > 0) tint.lerp(PALETTE.pavement, 0.8 * u); }`, placé après les teintes de forêt et de roche.
- [ ] **Step 6 : Lancer** `npx vitest run src/render/world` — attendu : tout passe ; golden inchangé.
- [ ] **Step 7 : Commit** `git commit -m "Ville de Montréal : plus de bosquets ni de prés, des arbres de rue, un sol de trottoir"`.

---

### Task 3 : Relever les immeubles (script et données)

**Files:**
- Create: `tools/routes/buildings-lib.mjs` (`hull`, `minRect`, déplacés de `tremblant-buildings.mjs`)
- Modify: `tools/routes/tremblant-buildings.mjs` (importe `buildings-lib.mjs` ; rien d'autre)
- Create: `tools/routes/montreal-buildings.mjs`
- Create: `src/domain/course/courses/montreal-buildings-data.ts` (produit par le script)
- Test: `src/domain/course/courses/montreal-buildings-data.test.ts`

**Interfaces:**
- Produces : `export const BUILDING_FIELDS = 8` et `export const MONTREAL_BUILDINGS: readonly number[]` dans `montreal-buildings-data.ts`, `BUILDING_FIELDS` nombres par immeuble, plan local de Montréal (`MONTREAL_ORIGIN`, x vers l'est, z vers le sud) : `x, z, largeur, profondeur, angle (degrés), hauteur des murs (m), mur (0 brique rouge, 1 pierre grise, 2 béton, 3 brique jaune, -1 inconnu), toit plat (1) ou à deux pans (0)`.

- [ ] **Step 1 : Test des données** : `MONTREAL_BUILDINGS.length % BUILDING_FIELDS === 0` ; entre 600 et 2 500 immeubles ; hauteurs entre 3 et 80 m ; largeur et profondeur entre 3 et 150 m ; aucun immeuble dont le centre est à moins de 7 m d'une route mesurée (`REGIONS.montreal.roads` n'est pas importable en `src/` : relire `MONTREAL_ROADS` avec `undelta`, comme `landmarks-lib.mjs`, ou projeter sur `placeLandmarks`) ; **aucun immeuble le long de `camillien` entre s = 0 et 2 980** (le test projette chaque centre sur Camillien et refuse ceux dont `s ∈ [0, 2980]` et dont la distance est < 60 m, sauf s'ils sont aussi à moins de 60 m d'une autre route).
- [ ] **Step 2 : Déplacer `hull` et `minRect`** de `tremblant-buildings.mjs` dans `buildings-lib.mjs` (exports), importer depuis le script Tremblant. Vérifier : `node --check tools/routes/tremblant-buildings.mjs` ; ne pas régénérer ses données.
- [ ] **Step 3 : Écrire `montreal-buildings.mjs`** sur le modèle exact de `tremblant-buildings.mjs` : région `REGIONS.montreal`, `NEAR_M = 80`, `CLEAR_M = 7`, aire entre 40 et 20 000 m², `LEVEL_M = 3,2`, `DEFAULT_LEVELS = 3` (Montréal est plus haute que les Laurentides). Seules les routes `parc`, `polytechnique`, `pagnuelo`, `parcBas` et le tronçon de `camillien` dont `project(line, p).s ≥ 2 980` sont balayées. Mur : `building:colour` / `building:material` → code (`brick` rouge→0, jaune/`yellow`→3, `stone`/`limestone`→1, `concrete`→2, sinon -1). Plat : toit plat d'OSM, ou aire > 400 m², ou type `apartments|commercial|retail|office|university|college|school|hospital|industrial`. Écrit `montreal-buildings-data.ts` avec l'en-tête « Fichier produit par … ne pas modifier à la main. © les contributeurs d'OpenStreetMap (ODbL) ».
- [ ] **Step 4 : Exécuter** `node tools/routes/montreal-buildings.mjs` (réseau : Overpass, cache disque ; en cas de panne, relancer). Lire le compte par route affiché ; s'il dépasse 2 500, baisser `NEAR_M` ; s'il est sous 600, le monter jusqu'à 120.
- [ ] **Step 5 : Lancer** `npx vitest run src/domain/course/courses/montreal-buildings-data.test.ts` — attendu : passe.
- [ ] **Step 6 : Commit** `git commit -m "Montréal : immeubles relevés dans OpenStreetMap (script et données)"`.

---

### Task 4 : Placer la ville dans le monde (domaine)

**Files:**
- Create: `src/domain/course/courses/montreal-city.ts`
- Test: `src/domain/course/courses/montreal-city.test.ts`

**Interfaces:**
- Consumes : `MONTREAL_BUILDINGS`, `BUILDING_FIELDS` (Task 3) ; `regionToWorld`, `MONTREAL_REGION` (`montreal.ts`).
- Produces : `export interface CityBuilding { x: number; z: number; w: number; d: number; angle: number; wallM: number; wall: number; flat: boolean }` (monde, `angle` en radians `atan2(dz, dx)`, mêmes champs que `PlacedBuilding` de Tremblant, sauf `wall` au lieu de `roof`).
- Produces : `export function measuredBuildings(): CityBuilding[]` ; `export function liaisonBuildings(line: readonly { x: number; z: number }[]): CityBuilding[]` ; `export function montrealBuildings(liaison: readonly { x: number; z: number }[]): CityBuilding[]` (les deux ensemble).

- [ ] **Step 1 : Tests** : `measuredBuildings().length` = nombre d'immeubles des données ; chacun est à moins de 400 m d'un point de `MONTREAL_REGION` placé (centre via `regionToWorld`). `liaisonBuildings(line)` avec une ligne droite de 1 100 m : des immeubles **des deux côtés** (au moins 10 de chaque) ; chaque immeuble à plus de `3.5 + 6` m de l'axe, **bord le plus proche compris** (pas seulement le centre) ; hauteurs entre 9 et 18 m ; deux voisins du même côté séparés d'au moins 2 m ; **déterministe** (deux appels égaux) ; aucun immeuble dans les 40 premiers mètres de chaque bout (carrefours).
- [ ] **Step 2 : Lancer** — attendu : échec (module absent).
- [ ] **Step 3 : Implémenter** `measuredBuildings` (même conversion que `placedBuildings` de `real-buildings.ts` : centre et direction par `regionToWorld`), `liaisonBuildings` (rangées de part et d'autre, retrait de 11 m du bord au premier mur, largeurs 12 à 30 m, profondeur 14 m, hauteurs 9 à 18 m, toit plat, mur tiré par un hasard reproductible de la position) et `montrealBuildings` (concaténation). Aucun import de `render/`.
- [ ] **Step 4 : Relancer** — attendu : passe.
- [ ] **Step 5 : Commit** `git commit -m "Montréal : placement des immeubles dans le monde, rangées de la liaison"`.

---

### Task 5 : Dessiner les immeubles (rendu)

**Files:**
- Create: `src/render/world/building-parts.ts` (`gableGeometry`, `hash`, déplacés de `real-buildings.ts`)
- Modify: `src/render/world/real-buildings.ts` (importe `building-parts.ts` ; rien d'autre)
- Create: `src/render/world/city-buildings.ts`
- Test: `src/render/world/city-buildings.test.ts`

**Interfaces:**
- Consumes : `montrealBuildings`, `CityBuilding` (Task 4) ; `CoarseGround` ; `WorldLayout`.
- Produces : `export function* buildCityBuildings(layout: WorldLayout, clearings: { x: number; z: number; r: number }[]): Steps<THREE.Group>` — groupe de `THREE.InstancedMesh` : `[0]` murs, `[1]` bandes de fenêtres, `[2]` dalles de toit, `[3]` pignons ; vide si le réseau n'a pas `montreal-parc`. Ajoute un disque `{x, z, r: hypot(w, d)/2 + 1.5}` à `clearings` par immeuble gardé.

- [ ] **Step 1 : Tests** (`new WorldLayout(COL_DES_ERABLES)`, `drain(buildCityBuildings(layout, clearings))`) : le groupe a 4 maillages instanciés ; `walls.count` > 600 ; `clearings.length` = `walls.count` ; `bandes.count` ≥ `walls.count` (au moins une bande par immeuble) ; dalles + pignons = `walls.count` (un toit chacun) ; **aucun** immeuble gardé n'a un coin à moins de `ROAD_HALF + 2` d'une route (`layout.nearestRoad(coin).dist`), la liaison comprise ; le test de `real-buildings.test.ts` passe toujours ; un réseau sans Montréal (`new WorldLayout(…)` du réseau des Érables seul, si l'export existe, sinon `layout.network.edges.has` simulé) donne un groupe vide.
- [ ] **Step 2 : Lancer** — attendu : échec.
- [ ] **Step 3 : Extraire** `gableGeometry` et `hash` dans `building-parts.ts`, les importer dans `real-buildings.ts` ; lancer `npx vitest run src/render/world/real-buildings.test.ts` — attendu : passe, aucune attente modifiée.
- [ ] **Step 4 : Implémenter `buildCityBuildings`** sur le modèle de `buildRealBuildings` (même pose sur le plus bas des deux sols — relief exact et maillage grossier —, mêmes `yield` tous les 60, filtre des emprises déjà prises). Formes : mur = boîte unitaire mise à l'échelle ; **bande de fenêtres** = boîte de 1,6 m de haut, `w + 0.12` × `d + 0.12`, vitre sombre bleutée, une par étage (étage = 3,2 m, de 1,3 m au sol jusqu'à `wallM - 1`) dans un seul maillage de capacité = somme des étages ; toit plat = dalle (corniche : `+0.6` m de débord, gris) ; **maison** = pas plat et `wallM ≤ 9,5` : toit à deux pans (`gableGeometry`, ardoise ou tôle sombre). Couleurs de mur : brique rouge, pierre grise, béton, brique jaune ; code -1 tiré par `hash` parmi ces quatre.
- [ ] **Step 5 : Relancer** les tests de `src/render/world` — attendu : tout passe.
- [ ] **Step 6 : Commit** `git commit -m "Montréal : immeubles à bandes de fenêtres, en instances groupées"`.

---

### Task 6 : Brancher la ville au monde, mesurer

**Files:**
- Modify: `src/render/world/world.ts` (après `buildRealBuildings`, ~l. 654 ; `near.adopt` ~l. 705 ; `group.add` ~l. 708 ; la mise à jour de `GroundedInstances`, là où `houses.update` est appelé)
- Test: `src/render/world/world-layout-golden.test.ts` (inchangé : doit passer)

**Interfaces:**
- Consumes : `buildCityBuildings` (Task 5), `WorldLayout.urbanAt` (Tasks 1-2).

- [ ] **Step 1 : Brancher** : `const city = yield* buildCityBuildings(layout, places.clearings); const cityGrounded = new GroundedInstances(city.children as THREE.InstancedMesh[]);` (avant la création de `Decor`, pour que ses `clearings` contiennent les immeubles) ; `near.adopt(city, opts.terrainRadiusM)` ; `group.add(city)` ; appeler `cityGrounded.update(...)` partout où `houses.update(...)` l'est (chercher `houses.` dans `world.ts` et `ride-view.ts`).
- [ ] **Step 2 : Lancer** `npx vitest run src/render` puis `npm run typecheck`, `npm run lint` — attendu : propres.
- [ ] **Step 3 : Budget** : `npm run build` puis `npm run budget` — attendu : réussi, les octets du lancement inchangés (le module de données est dans le chargement différé de la vue 3D ; vérifier avec `vite build` que `montreal-buildings-data` n'est pas dans le paquet d'entrée).
- [ ] **Step 4 : Coût de dessin et de construction** : avec le banc `tools/perf` (voir `docs/performance.md`, audit de Montréal), mesurer sur Montréal **avant** (`git stash` ou `origin/main`) et **après** : appels de dessin, durée de construction de la vue, image par seconde. Règle d'acceptation : au plus 6 appels de dessin de plus (4 maillages + ombres), construction de la vue au plus +10 %. Au-delà : remplacer le balayage linéaire des `clearings` dans `Decor` par une grille avant de continuer. Écrire les mesures dans le compte rendu et dans `docs/performance.md` (une carte, comme les autres PR).
- [ ] **Step 5 : Voir** : lancer le serveur de dev, ouvrir `?course=montreal` ou le choix de Montréal, rouler les avenues du Parc, Pagnuelo, la Polytechnique et la liaison, sur desktop et en émulation iPhone 13 (844 × 390) : immeubles des deux côtés, pas d'immeuble dans la route, forêt sur Camillien-Houde, fondu doux aux deux bouts. Captures dans `.e2e/` (hors dépôt). Noter ce qui choque (échelle, couleurs, trou dans une rangée) et le corriger avant de passer à la suite.
- [ ] **Step 6 : Commit** `git commit -m "Montréal : la ville entre dans le monde (immeubles, arbres, sol), mesures de coût"`.

---

### Task 7 : E2e, nouveauté, documents

**Files:**
- Modify: `tools/e2e/scenarios/montreal.cjs`
- Create: `src/domain/whatsnew/catalog/2026-12-17-montreal-ville.ts`
- Modify: `docs/design/vraies-routes.md` (section Montréal : « La ville n'est pas dessinée » → ce que le lot 1 apporte ; « Reste à faire »)
- Modify: `docs/superpowers/specs/2026-12-17-montreal-ville-design.md` (écart `'town'`/`'park'`)

- [ ] **Step 1 : Étendre le scénario `montreal`** : dans la sortie avec le trainer simulé qui existe déjà, laisser rouler le temps que la vue 3D soit construite (attente déjà utilisée par les autres scénarios : `tools/e2e/lib.cjs`), prendre une capture `.e2e/montreal-ville-<profil>.png` ; échec si la page a des erreurs (`errors`) ou si la capture est uniforme (un seul pixel dominant à plus de 95 %, pour attraper un monde qui n'a pas dessiné). Le scénario ouvre sa page par `openPage` : jamais d'appareil fixé en dur.
- [ ] **Step 2 : Nouveauté** : `2026-12-17-montreal-ville.ts`, `kind: 'improved'`, `icon: 'route'`, titre « Montréal devient une ville », texte : « Sur le circuit du GP de Montréal, tu roules entre de vrais immeubles et sur un sol de trottoir ; la forêt reste sur la montée Camillien-Houde. » ; pas de `featured` (une seule par lot). Modèle : un fichier voisin du dossier.
- [ ] **Step 3 : Lancer** `npx vitest run src/domain/whatsnew --experimental.fsModuleCache=false` — attendu : passe (ordre, ids, jargon).
- [ ] **Step 4 : Documents** : mettre à jour `vraies-routes.md` (immeubles : faits ; reste : carrefours et voitures, lots 2 et 3) ; noter l'écart dans la spec.
- [ ] **Step 5 : Vérifications finales** : `npm run typecheck`, `npm run lint`, `npx vitest run`, `npm run budget` (les e2e : la CI, `npm run e2e -- montreal --profile all` seulement si demandé).
- [ ] **Step 6 : Commit, puis PR vers `main`** (`gh pr create --base main`), compte rendu : « entrée de nouveauté ajoutée : Montréal devient une ville » ; « vérifié sur desktop, mac, pixel9, iphone13, ipad » seulement si la CI l'a confirmé ; dire que WebKit de Playwright n'est pas Safari et que la fluidité sur appareils réels reste à voir.

---

## Auto-revue

- **Spec, lot 1 :** immeubles réels avec hauteur (Tasks 3-5) ; forêt sur Camillien seul, fondu (Task 1) ; arbres de rue, sol de trottoir (Task 2) ; `clearings` (Task 5-6) ; liaison urbaine (Tasks 1, 4) ; tests domaine, rendu, e2e cinq profils, nouveauté (Tasks 3-7) ; budget et appels de dessin (Task 6). Rien d'oublié.
- **Cohérence des noms :** `RealRegion.city`, `urbanAt(x, z, hit)`, `hasCity`, `urbanTreeChance`, `CityBuilding`, `montrealBuildings`, `buildCityBuildings`, `BUILDING_FIELDS` / `MONTREAL_BUILDINGS` : identiques d'une tâche à l'autre.
- **Ordre :** 1 → 2 (utilise `urbanAt`) ; 3 → 4 → 5 → 6 (la chaîne des immeubles) ; 1-2 et 3-5 sont indépendantes l'une de l'autre et ne se rejoignent qu'à la Task 6.
