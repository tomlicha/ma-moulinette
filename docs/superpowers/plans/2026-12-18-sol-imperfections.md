# Sol moins uni : plan de construction

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** La route, le bas-côté et le pré prennent de la matière et des défauts, sans paraître sales ni coûter d'images.

**Architecture:** Deux textures peintes par le code (bande de route, tuile de pré), préparées par étapes avant la première image et libérées avec la vue ; cailloux, lisière et feuilles semés le long des routes dans les lots du décor. L'essai (modifications non validées de ce dossier) fixe l'aspect : il est réécrit proprement, ses valeurs sont reprises.

**Tech Stack:** TypeScript, three r186 (WebGPU/TSL), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-18-sol-imperfections-design.md`

## Global Constraints

- Aucun bruit calculé au pixel sur une grande surface ; aucun `texture()` dans une branche `If`.
- Rien à télécharger, aucun poids ajouté au lancement.
- L'aspect validé ne change pas (mêmes graines, mêmes valeurs que l'essai).
- `src/render` ne fait importer que des couches inférieures (ESLint).
- Profil `low` : textures deux fois plus petites, moins d'objets.
- Tests lancés depuis PowerShell ; e2e laissés à la CI.

## Review Focus

- Carrefour : un caillou ou une touffe semé depuis une route ne doit pas tomber sur la chaussée d'une autre.
- Voie rapide, ville, campagne, parc : le sable ne mord pas sur le bitume, rien n'est semé.
- Trottoir, rocaille, grève : ni terre, ni fleurs, ni trèfle.
- Route très longue (90 km) : les rustines ne tremblent pas (coordonnées ramenées dans une période).
- Retour à l'accueil puis nouvelle sortie : textures libérées puis repeintes, image identique.

---

### Task 1: Peinture des tuiles

**Files:** Create `src/render/world/ground-paint.ts`, `ground-paint.test.ts`.

**Interfaces — Produces:** `ROAD_TILE_M = 28`, `GROUND_TILE_M = 12`, `ROAD_SIZE = { w: 512, h: 2048 }`, `GROUND_SIZE = 1024` ; `paintRoad(widthM: number): Steps<Uint8Array>`, `paintGround(): Steps<Uint8Array>` (RGBA) ; `halve(data: Uint8Array, w: number, h: number): Uint8Array` (moyenne 2 × 2).

- [ ] Tests : même résultat deux fois ; raccord (l'écart moyen entre la première et la dernière rangée n'excède pas 1,5 fois celui de deux rangées voisines) ; le canal B de la route est nul à plus de 0,25 m des bords ; `halve` moyenne quatre texels ; plus de 20 étapes, la plus longue sous 60 ms.
- [ ] Lancer : `npx vitest run src/render/world/ground-paint` → échec.
- [ ] Déplacer la peinture de `ground-wear.ts`, en générateurs.
- [ ] Lancer → succès. Commit.

### Task 2: Textures et nœuds

**Files:** Rewrite `src/render/world/ground-wear.ts`, create `ground-wear.test.ts`.

**Interfaces — Consumes:** Task 1. **Produces:** `bakeGroundWear(scale: 1 | 0.5): Steps` ; `releaseGroundWear(): void` ; `turfShare(parts: { rock: number; scree: number; urban: number; shore: number }): number` ; `asphaltWear(): Node<'vec3'>` (lit l'attribut `roadUv` = lat, s, sableux) ; `asphaltPatch(): Node<'vec3'>` (carrefours) ; `paintedLine(paint: THREE.Color): Node<'vec3'>` ; `grained(color: THREE.Color): Node<'vec3'>` (bas-côtés) ; `meadowWear(meadow: Node<'vec3'>, turf: Node<'float'>): Node<'vec3'>`.

- [ ] Tests : `turfShare` vaut 1 sans rien et 0 pour chacune des quatre parts à 1 ; après `bakeGroundWear(0.5)` la route fait 256 × 1024 ; après `releaseGroundWear` une nouvelle préparation rend une texture neuve et les mêmes octets.
- [ ] Échec, puis implémentation, succès, commit.

### Task 3: Route et pré

**Files:** Modify `world.ts` (`ribbon`, `buildRoad`, `buildWorldSteps`, `WorldOptions.wearScale`), `terrain.ts` (attribut `turf`), `terrain.test.ts`, `ride-view.ts` (`dispose`).

**Interfaces — Consumes:** Task 2. `roadUv` : `(lat, s − période(s0), sableux)`, sableux = `characterAt` indéfini.

- [ ] Tests dans `terrain.test.ts` : les morceaux portent `turf`, dans [0, 1], avec des sommets à 1 ; dans le réseau urbain, des sommets à 0.
- [ ] Échec, puis branchement, succès, `npx tsc --noEmit`, commit.

### Task 4: Cailloux, lisière, feuilles

**Files:** Create `src/render/world/verges.ts`, `verges.test.ts` ; modify `decor.ts`.

**Interfaces — Produces:** `roadSpans(edges, chunkM): Map<number, Span[]>` ; `strewVerges(layout, spans, i, j, opts: { density: number; clear: (x, z) => boolean }): { pebble: Batch; tuft: Batch }`. `DecorOptions` gagne `pebbleCapacity` (5000 / 1800) et `vergeDensity` (1 / 0,5) ; `tuftCapacity` 4500 / 1800.

- [ ] Tests sur `WORLDS` : même semis deux fois ; tout caillou à plus de `ROAD_HALF + 0.3` de toute route ; feuilles (échelle y < 0,01) seulement sous les érables ; rien sur une route à caractère ; densité 0,5 donne moins d'objets ; un morceau ne visite que ses tronçons (moins de 5 ms).
- [ ] Échec, puis implémentation, succès, commit.

### Task 5: Nouveauté, mesures, PR

**Files:** Create `src/domain/whatsnew/catalog/2026-12-18-sol-moins-uni.ts` ; modify `docs/performance.md`, spec si un écart.

- [ ] `npx vitest run --experimental.fsModuleCache=false`, `npm run lint`, `npm run build` (budget de lancement).
- [ ] Captures après : départ, érables, ville, montagne ; en WebGPU et `webgl=1`.
- [ ] `tools/perf/run-bench.mjs` avant (`origin/main`) et après, `VSYNC=1`, qualités `high` et `low`.
- [ ] Relecture du diff, fusion de `origin/main`, PR vers `main` (sans fusion automatique).
