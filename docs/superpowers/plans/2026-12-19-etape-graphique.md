# L'étape supérieure du rendu : plan de construction

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lumière plus contrastée, une nuance par facette sur les arbres, un pré plus dense (herbes basses, buissons, arbres et rochers isolés), herbe fraîche partout, sans perdre la cadence régulière de l'Intel UHD 630.

**Architecture:** Des valeurs changées là où elles vivent (`palette.ts`, `ambiance.ts`, `renderer.ts`, `terrain.ts`, `decor.ts`), une fonction de géométrie `speckled` (nuance par triangle, graine fixe) dans `geometry-utils.ts`, et des options de densité ajoutées à `DecorOptions` pour que le profil `low` en prenne la moitié. Aucun paramètre `look` : l'essai `essai-etape-graphique` (commit `9af346c`, worktree `zwift-2-look`) sert seulement de référence de valeurs.

**Tech Stack:** TypeScript, three r186 (WebGPU/TSL), Vitest, Playwright (tools/e2e).

**Spec:** `docs/superpowers/specs/2026-12-19-etape-graphique-design.md`

## Global Constraints

- Valeurs de l'essai reprises telles quelles (section « Valeurs de référence » de la spec) ; l'aspect validé sur captures ne change pas.
- Aucun bruit calculé au pixel ajouté, rien à télécharger, rien ajouté au lancement (budget 165 Kio : si `npm run build` le dépasse, s'arrêter et le dire à Tom).
- `src/render` n'importe que des couches inférieures (ESLint) ; rien dans `main.ts`.
- Tests lancés depuis PowerShell, avec `--experimental.fsModuleCache=false` quand le catalogue des nouveautés change ; e2e joués par la CI (pas en local), sur les cinq profils.
- Herbe jamais olive ni brune ; arbres pas plus sombres qu'aujourd'hui en moyenne.
- Une mesure de performance à la fois, quand aucune autre session ne mesure.

## Review Focus

- Hiver (Montréal, Tremblant) : ni herbes ni buissons sur la neige, comme aujourd'hui ; les buissons prennent la neige des couronnes (test, Task 3).
- Ville et trottoirs : pas de buissons, comme pas de bosquets (test, Task 3).
- Bord de lac : un buisson enfoncé ne doit pas finir sous l'eau ni sur la grève (même contrôle que les arbres, test, Task 3).
- Couchant et nuit : le couchant suit le jour en proportion, la nuit ne bouge pas (test, Task 1).
- Garage (même moteur de rendu, exposition 1,06) : capture avant / après, Task 5.

---

### Task 1: Couleurs et lumière

**Files:**
- Modify: `src/render/core/palette.ts`, `src/render/core/ambiance.ts` (`DAY`, `SUNSET`), `src/render/core/renderer.ts:31`, `src/render/world/terrain.ts:67-83`, `src/render/world/decor.ts` (couleur des touffes)
- Create: `src/render/core/ambiance.test.ts`

**Interfaces:**
- Produces: les nouvelles valeurs de `PALETTE`, `DAY`, `SUNSET` ; `export const TONE_EXPOSURE = 1.06` dans `renderer.ts`.

- [ ] **Step 1: Tests** dans `ambiance.test.ts` :
  - `DAY` : `sunIntensity` 4.0, `hemiIntensity` 1.3, `hemiSky` `0xb8d4ff`, `hemiGround` `0x6a8a52`, `fogDensity` 0.00009.
  - `SUNSET` suit le jour en proportion : `sunIntensity` ≈ 3.1 × 4.0 / 2.7 (4.59, à 0,01), `hemiIntensity` 1.3, `fogDensity` ≈ 0.00016 × 0.00009 / 0.00013 (0.000111, à 1e-6).
  - `NIGHT` inchangée : `sunIntensity` 1.05, `hemiIntensity` 1.35, `fogDensity` 0.00011.
- [ ] **Step 2:** `npx vitest run src/render/core/ambiance` → échec.
- [ ] **Step 3: Valeurs.** `PALETTE` : `grassDark` `0x4fa63a`, `grassLight` `0x9fdc58`, `grassDry` `0xb2de68`, `forestFloor` `0x3a8f48`, `leafLitter` `0xd99a3e`, `road` `0x62687c`, `mountainGrass` rafraîchi dans la même teinte (départ `0x7cbc58`, à régler sur capture de 12 km). `DAY` et `SUNSET` comme les tests. `renderer.toneMappingExposure = TONE_EXPOSURE`. `terrain.ts` : poids des plaques sèches 0.55 → 0.3, litière sous les érables 0.55 → 0.25. `decor.ts` : touffes tirées vers `grassDry` de `rand() * 0.25` au lieu de `0.6`. Mettre à jour les commentaires qui citent les anciennes valeurs (« Soleil et ciel à parts presque égales », densité de brume à 2 km).
- [ ] **Step 4:** `npx vitest run src/render` → succès (corriger les instantanés qui citent la palette seulement s'ils l'attendent explicitement).
- [ ] **Step 5: Commit** « Lumière plus contrastée et herbe fraîche ».

### Task 2: Une nuance par facette

**Files:**
- Modify: `src/render/core/geometry-utils.ts`, `src/render/world/decor.ts` (`firGeometry`, `leafShade`, `leafyGeometry`)
- Create: `src/render/core/geometry-utils.test.ts`

**Interfaces:**
- Produces: `speckled(geo: THREE.BufferGeometry, amount: number, seed: number): THREE.BufferGeometry` — multiplie l'attribut `color` par un facteur tiré par triangle dans `[1 − amount, 1 + amount]`, même graine → même résultat ; sans attribut `color`, rend la géométrie intacte. Géométrie non indexée attendue (celle de `faceted` / `lumpy`).

- [ ] **Step 1: Tests** : les trois sommets d'un triangle reçoivent le même facteur ; deux appels de même graine sur deux copies donnent les mêmes couleurs, deux graines différentes non ; tous les facteurs dans `[1 − amount, 1 + amount]` ; moyenne des facteurs sur une icosphère subdivisée à 0,03 de 1 ; sans `color`, la géométrie revient identique.
- [ ] **Step 2:** `npx vitest run src/render/core/geometry-utils` → échec.
- [ ] **Step 3:** Écrire `speckled` (générateur congruentiel de l'essai : `r = (r * 9301 + 49297) % 233280`, départ `seed * 9301 + 49297`). Dans `decor.ts` : feuillus proches ±0.2 (graine 3), lointains ±0.18 (5), sapins proches ±0.16 (7), lointains ±0.14 (9) ; `leafShade` devient `(0.76 + 0.4 * smoothstep(2.2, 5.6, y)) * (0.86 + 0.18 * smoothstep(-0.7, 0.5, ny))`. Le tronc lointain peint en bois n'est pas nuancé (nuancer `farCrown` avant la fusion).
- [ ] **Step 4:** `npx vitest run src/render` → succès (le test d'hiver sur `tierTop` doit tenir).
- [ ] **Step 5: Commit** « Une nuance par facette sur les arbres ».

### Task 3: Densité et buissons

**Files:**
- Modify: `src/render/world/decor.ts` (`DecorOptions`, `DECOR_HIGH`, `DECOR_LOW`, semis des arbres et des touffes, `TUFT_RANGE_M`, `TUFT_BAND_M`), `src/render/world/decor.test.ts`, `src/render/world/world.ts` (rien si les options suffisent)

**Interfaces:**
- Produces: `DecorOptions` gagne `tuftRangeM: number`, `tuftBandM: number`, `tuftHeight: number`, `bushShare: number`, `meadowTreeChance: number`, `roadsideTreeChance: number` ; `Decor.counts(): { trees: number; bushes: number; tufts: number; rocks: number }` (instances semées à l'instant, pour les tests et Task 4).
- `DECOR_HIGH` : `treeCapacity` 6500, `rockCapacity` 2400, `treeAttempts` 170, `rockAttempts` 30, `tuftCapacity` 16000, `tuftAttempts` 3200, `tuftRangeM` 150, `tuftBandM` 80, `tuftHeight` 0.55, `bushShare` 0.4, `meadowTreeChance` 0.09, `roadsideTreeChance` 0.55, `pebbleCapacity` 5000, `vergeDensity` 1.
- `DECOR_LOW` (spec : moitié de la densité) : `treeCapacity` 1800, `rockCapacity` 500, `treeAttempts` 60, `rockAttempts` 6, `tuftCapacity` 3600, `tuftAttempts` 640, `tuftRangeM` 110, `tuftBandM` 60, `tuftHeight` 0.55, `bushShare` 0.4, `meadowTreeChance` 0.04, `roadsideTreeChance` 0.3, `pebbleCapacity` 1800, `vergeDensity` 0.5.

- [ ] **Step 1: Tests** dans `decor.test.ts` (Col des Érables, `vallee` à 600 m, après `prime`/`update`) :
  - `DECOR_HIGH` sème plus de touffes et d'arbres que `DECOR_LOW` au même endroit, et des buissons (`bushes > 0`).
  - Tous les buissons ont une échelle entre 0.28 et 0.46 et leur couronne (bas à `(3.9 − 1.95) × échelle` au-dessus du pied) touche le sol : position y du lot ≤ sol − 0.1.
  - Aucune touffe plus haute que `0.85 × tuftHeight` (échelle y).
  - Montréal en ville (un point où `urbanAt` vaut 1) : `bushes === 0`.
  - Hiver (`WinterMask.of(layout, true)`) : les buissons, qui sont des feuillus, prennent la neige comme les couronnes ; les touffes non (test existant étendu).
  - Bord de lac de La Rive : aucun buisson à moins de 7 m de l'eau (`waterAt(...).sd`).
- [ ] **Step 2:** `npx vitest run src/render/world/decor` → échec.
- [ ] **Step 3:** Semis : `bush = rand() < opts.bushShare * (1 − cover)`, jamais en ville (`urban > 0` → pas de buisson), échelle `0.28 + rand() * 0.18`, enfoncé de `scale * 2.4`, jamais sapin. Chance d'arbre : `opts.meadowTreeChance` remplace 0.04, `opts.roadsideTreeChance + 0.6 * autumn` remplace `0.3 + 0.6 * autumn`. Touffes : bande, portée et hauteur lues dans les options. Les buissons tombent dans le lot des feuillus (mêmes dessins, aucun appel de dessin en plus) ; `counts()` les compte à part au semis.
- [ ] **Step 4:** `npx vitest run src/render` → succès.
- [ ] **Step 5: Commit** « Pré plus dense : herbes basses, buissons, arbres et rochers isolés ».

### Task 4: Scénario de bout en bout « monde »

**Files:**
- Create: `tools/e2e/scenarios/monde.cjs`
- Modify: `src/render/ride-view.ts` (`decorState()`), `src/composition/ride.ts` (crochet de développement), `tools/e2e/README.md` (ligne du scénario), `tools/e2e/durations.json` si la CI l'exige

**Interfaces:**
- Consumes: `Decor.counts()` (Task 3).
- Produces: `RideView.decorState(): { trees: number; bushes: number; tufts: number; rocks: number }` ; en développement, `globalThis.__moulinetteDecor = () => rideViews.view?.decorState()` à côté de `__moulinetteWinter`.

- [ ] **Step 1:** Scénario sur le modèle de `hiver.cjs` (page par `openPage`, jamais d'appareil fixé) : sortie au Col des Érables avec le trainer simulé, attendre au plus 300 s que `__moulinetteDecor()` rende `tufts > 0`, puis marquer : `bushes > 0`, `trees > 0`, aucune erreur de page ; capture `.e2e/monde-<profil>.png`.
- [ ] **Step 2:** `npx tsc --noEmit` et `npm run lint` → succès. Le scénario est joué par la CI sur `--profile all` (desktop, mac, pixel9, iphone13, ipad).
- [ ] **Step 3: Commit** « e2e : le monde se peuple sur les cinq appareils ».

### Task 5: Mesures, captures, nouveauté, PR

**Files:**
- Create: `src/domain/whatsnew/catalog/2026-12-19-monde-plus-vivant.ts` (`kind: 'improved'`, une icône existante, texte du point de vue du cycliste, p. ex. « Plus de lumière et d'ombre sur les arbres, une herbe plus verte, des buissons et des fleurs le long de la route. »)
- Modify: `docs/performance.md` (une carte de mesures), la spec si un écart

- [ ] **Step 1:** `npx vitest run --experimental.fsModuleCache=false`, `npm run lint`, `npm run build` (budget de lancement) → succès.
- [ ] **Step 2: Captures** avant (`origin/main`) / après, `tools/perf/run-bench.mjs` avec `SHOT=` et `pret` : Col des Érables 1,5 / 6 / 12 km, Montréal (et `hiver`), Tremblant (et `hiver`), Alpe d'Huez, couchant de La Rive, garage (`PAGE=garage-bench`), et une en `webgl`. Les montrer à Tom ; retoucher seulement ce qui jure (dont `mountainGrass`).
- [ ] **Step 3: Mesure Intel UHD 630**, avant / après, `VSYNC=1`, `HEADFUL=1`, `dyn=1`, 60 s, qualités `high` et `low` (915 × 412), Érables, Montréal, Tremblant, Alpe : relever `uneven` et les images de plus de 33 ms. Si l'après est moins régulier : réduire `tuftRangeM` (150 → 120), puis `tuftAttempts`, et remesurer ; ne jamais toucher à la lumière ni aux facettes. Reporter dans `docs/performance.md`.
- [ ] **Step 4:** Relire le diff, fusionner `origin/main`, pousser `etape-graphique`, ouvrir la PR vers `main` (sans fusion automatique), avec les captures et les mesures.
