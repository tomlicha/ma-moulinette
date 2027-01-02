# Kit du coureur (coiffes, chaussures, cheveux) : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refaire les cheveux et la casquette, puis faire gagner par niveau la Visière (3), la Fusée (7), le Bob (12) et la Céleste (18).

**Architecture:** Les formes des prototypes passent dans `tools/assets/`. La casquette, la chaussure d'origine et les cheveux restent dans les personnages ; les quatre pièces à gagner sont des GLB à part, posés sur l'os de la tête ou des pieds par `GearSwap`, comme les casques. Le domaine gagne deux emplacements et un genre de pièce, « débloquée au niveau N ».

**Tech Stack:** TypeScript, three/webgpu, Vitest, Playwright (`tools/e2e/`).

**Spec:** `docs/superpowers/specs/2027-01-02-kit-course-coiffes-chaussures-design.md`

**Source des formes :** prototypes du commit `86e800006aab10f130c7d63c08092a94ba5d221f`, dossier `tools/preview/essais/` (`git fetch origin <sha>` s'il manque) : `hair.ts`, `caps.ts`, `shoes.ts`, `kit.ts`, `optimise.ts`. La version à reprendre est l'allégée (`OPT=1`) : garder les valeurs « light » de `q()` et supprimer l'autre.

## Global Constraints

- Noms : « Visière », « Bob », « Fusée », « Céleste » ; aucune marque ni logo imité.
- Déblocage au niveau vélo : Visière 3, Fusée 7, Bob 12, Céleste 18 ; automatique, sans prendre la place d'un choix.
- Logo : `public/favicon.svg` en pièce cousue ; couleurs `#BFE0F0`, `#FF8743`, `#C2410C`, blanc.
- Le jeu dessine seulement l'avant des faces (`FrontSide`).
- Texte visible par `tr`, avec `en.json`, `de.json`, `es.json`. Rien dans `main.ts`. Couches respectées.
- Une entrée de nouveauté par pull request. E2E sur la CI, cinq profils ; unitaires, lint, `tsc`, `npm run budget` en local.
- Tout changement d'apparence suit le skill `design-iteratif` ; toute scène animée, `scenes-animees`.
- Trois pull requests : tâches 1-3, puis 4-7, puis 8-9. Chaque lot part de `main` après la fusion du précédent.

## Review Focus

1. Coureuse avec une coiffe modelée sur la tête d'homme : ni peau ni cheveux à travers (tâches 3 et 5).
2. Modèle qui ne se charge pas (hors ligne) : la casquette ou la chaussure d'origine reste, jamais de tête ou de pieds nus (tâche 6).
3. Choix changé pendant un chargement : l'ancien modèle qui arrive tard n'apparaît pas ; changer de personnage ne double rien (tâche 6).
4. Pièce portée sur un appareil au carnet incomplet (niveau affiché plus bas) : elle reste portée (tâche 4).
5. Coureur vu de loin, modèle allégé : pas de plaques chauves ni de cheveux à travers la casquette (tâches 2 et 3).

---

## Lot 1 : cheveux et casquette

### Task 1: Retirer les faces qu'on ne voit jamais

**Files:** Create `tools/assets/hidden-faces.ts`, `tools/assets/hidden-faces.test.ts`.

**Interfaces:**
- Produces: `dropHidden(b: MeshBuilder, r: { from: number; to: number; occluders: 'self' | 'all' }): { before: number; after: number }` (indices de triangles ; `all` : tout ce qui précède `to`) ; `compact(b: MeshBuilder): void`.

- [ ] Tests : deux cubes emboîtés tournés dehors, `'self'` → `after === 12` ; plan seul → inchangé ; une face tournée vers l'intérieur ne cache rien ; après `compact`, `positions.length / 3 === new Set(indices).size` et `ao`, `paint`, `regions` suivent.
- [ ] `npx vitest run tools/assets/hidden-faces` : échec (module absent).
- [ ] Porter `optimise.ts` sous ces noms.
- [ ] Même commande : tout passe. Commit.

### Task 2: Les cheveux en mèches

**Files:** Create `tools/assets/hair.ts`, `tools/assets/hair.test.ts`. Modify `tools/assets/head.ts` (`buildHead` : remplace `hairPoints` + `addPart` des cheveux et `buildPonytail`), `tools/assets/build.ts`, les six `src/assets/{avatar,runner,garage}*.glb`.

**Interfaces:**
- Consumes: `dropHidden`, `compact`.
- Produces: `hairstyle(b: MeshBuilder, F: Frame, f: FaceShape, gear: Sdf | undefined, tie: V3[]): void`.

- [ ] Tests, pour `m` et `f` : tous les triangles sont de la zone `hair` ; après `dropHidden`, ≤ 17 000 (`m`) et ≤ 15 000 (`f`) ; aucun sommet hors de `hairCover` de plus de 1 mm avec le casque ; au moins 98 % de l'aire des faces a `normale · (centre − centre du crâne) > 0`.
- [ ] Ils échouent ; porter `hair.ts`, brancher dans `buildHead`, appliquer `dropHidden` (occulteurs : cheveux et peau de la tête).
- [ ] `npm run assets -- avatar runner garage avatar-f runner-f garage-f`, puis `npx vitest run tools/assets src/render` : tout passe (mettre à jour les instantanés voulus).
- [ ] `design-iteratif` : captures `FrontSide` des deux personnages, à vélo, à pied, au garage, et de loin (modèle léger). Corriger la queue de cheval (plate, bords sombres) et le reflet gris jusqu'à liste vide ; envoyer avant/après à Tom.
- [ ] Commit.

### Task 3: La casquette retravaillée et son logo

**Files:** Create `tools/assets/badge.ts`, `tools/assets/cap.ts`, `tools/assets/cap.test.ts`. Modify `tools/assets/head.ts` (retire `cap`, `capCrown`, `capBrim`, `capRegion`), `src/render/core/asset-contract.ts` (zone `badge`, blanche), `src/render/riders/light-assets.ts` (`CAP` inclut `badge`), `src/render/riders/helmet-swap.ts` (`OWN_SHELL` inchangé), `src/render/riders/piece-framing.ts` (`HELMET` inclut `badge`), `src/assets/runner*.glb`. Delete `tools/preview/essais/`.

**Interfaces:**
- Produces: `addBadge(b: MeshBuilder, surface: { from: number; to: number }, at: { y: number; size: number }, region: RegionName): void` ; `runningCap(b: MeshBuilder, F: Frame): void` (zones `helmet`, `helmetAlt`, `helmetLiner`, `badge`). Les couleurs du logo sont peintes sur la zone blanche (`paint = linéaire(couleur) − 1`). Logo de la casquette : `{ y: 0.08, size: 0.036 }`.

- [ ] Tests : casquette ≤ 12 500 triangles ; zones exactement les quatre ; logo devant (`z > 0` local), ses faces regardent dehors, ses quatre couleurs présentes ; aucun sommet de la casquette à l'intérieur de `skinSdf` du visage `f` de plus de 1 mm côté visible.
- [ ] Ils échouent ; porter `runningCap`, `brim`, `tube`, le logo ; appliquer `dropHidden` (`'self'`).
- [ ] Régénérer les coureurs ; `npx vitest run tools/assets src/render`, `npm run lint`, `npx tsc --noEmit`, `npm run budget` : tout passe.
- [ ] `design-iteratif` : vestiaire, garage, sortie à pied, photo de la pièce. Mesurer triangles et temps d'image de la vue de sortie avant/après (`scenes-animees`).
- [ ] Nouveauté `improved`, `icon: 'people'`, titre « Un coureur mieux coiffé ». Supprimer les essais. Commit, pousser, ouvrir la PR 1.

## Lot 2 : déblocage, Visière et Bob

### Task 4: Le domaine

**Files:** Modify `src/domain/progress/wardrobe/{pieces,wardrobe,closet-content}.ts` et leurs tests, `src/composition/progress-kit.ts`. Create `src/domain/progress/wardrobe/gear-model.ts`.

**Interfaces:**
- Produces: `type CapModel = 'cap' | 'visor' | 'bucket'` ; `type ShoeModel = 'trainer' | 'rocket' | 'sky'` ; `type GearModel = 'visor' | 'bucket' | 'rocket' | 'sky'` ; `Shape.capModel?`, `Shape.shoeModel?` ; emplacements `capmodel`, `shoemodel`, dans `SLOTS` et `RUN_SLOTS` seulement pour la course (`slotsOf('bike')` ne les contient pas) ; `Piece.from` gagne `'unlock'`, `Piece.level?: number` ; pièces `casquette-visiere` (3, « Visière »), `casquette-bob` (12, « Bob ») ; `ownedPieces(wardrobe, rewards, level: number)` ; `wear(wardrobe, rewards, level, slot, pieceId, sport)` ; `unlockedAt(level: number): Piece[]` ; `ClosetContent.locked: Piece[]` ; `slotPieces` et `slotCells` prennent `locked` après `shop`.

- [ ] Tests : `ownedPieces(w, [], 2)` sans Visière, avec `3` elle y est ; au niveau 30 elles y sont toutes sans choix pris ; `offerAt` ne les propose jamais ; `wear` au niveau 2 ne change rien ; `paintsOf({ capmodel: 'casquette-visiere' }).capModel === 'visor'` quel que soit le niveau ; `slotsOf('bike')` sans les nouveaux emplacements ; `checkLook` garde `capmodel`.
- [ ] Ils échouent ; implémenter ; `npx vitest run src/domain` et `npx tsc --noEmit` passent. Commit.

### Task 5: Les modèles Visière et Bob

**Files:** Create `tools/assets/gear-glb.ts`, `tools/assets/caps-extra.ts` et tests, `src/assets/cap-{visor,bucket}.glb`. Modify `tools/assets/build.ts`, `asset-contract.ts` (zone `shellBadge`, blanche).

**Interfaces:**
- Consumes: `addBadge`, `dropHidden`.
- Produces: `buildCap(out: string, model: 'visor' | 'bucket'): Promise<{ triangles: number; bytes: number }>` ; nœud `gear` dans le repère de l'os `head` (comme `buildHelmet`) ; zones `shell`, `shellAlt`, `shellCore`, `shellBadge`. Logo : Visière `{ y: 0.0622, size: 0.018 }`, Bob `{ y: 0.093, size: 0.033 }`.

- [ ] Tests : Visière ≤ 7 500, Bob ≤ 10 500 ; zones dans la liste ci-dessus ; logo de la Visière entièrement sur le bandeau ; ni l'un ni l'autre ne rentre dans les deux visages.
- [ ] Porter `visor` et `bob`, `npm run assets -- cap-visor cap-bucket`, tests verts. Commit.

### Task 6: Les poser sur le coureur

**Files:** Create `src/render/core/gear-assets.ts`, `src/render/riders/gear-swap.ts` et test. Modify `src/render/core/region-material.ts`, `src/render/riders/{helmet-swap,runner,posed-figure,piece-studio,rider-stage}.ts`, `src/render/garage/garage-rider.ts`.

**Interfaces:**
- Produces: `loadGear(model: GearModel, light?: boolean): Promise<THREE.Group>`, `readyGear(model, light?)` (même contrat que `loadHelmet`) ; `class GearSwap { constructor(figure: THREE.Object3D, material: RegionMaterial, casting?: () => boolean, load?, ready?); dispose(): void }` ; `RegionMaterial.onShape(listener: (kit: Kit) => void): () => void` (plusieurs abonnés, remplace la propriété). Zones cachées sous une autre coiffe : `helmet`, `helmetAlt`, `helmetLiner`, `badge`.

- [ ] Tests (chargeurs injectés) : Visière portée → un enfant sur `head`, les quatre zones cachées ; chargement qui échoue → rien de caché ; Visière puis Bob avant la fin du chargement → seul le Bob ; retour à la casquette → plus d'enfant ; deux abonnés `onShape` reçoivent la tenue ; `dispose` retire tout.
- [ ] Ils échouent ; implémenter sur le modèle de `HelmetSwap` ; `Runner` crée et libère son `GearSwap` (y compris dans `setAvatar`) ; posed-figure, piece-studio et rider-stage attendent `loadGear` comme `loadHelmet`.
- [ ] `npx vitest run src/render` passe. Commit.

### Task 7: Vestiaire, fête, scénario

**Files:** Modify `src/ui/progress/{closet-model,closet-screen,piece-art,piece-tile-art,level-party}.ts`, `src/ui/home/garage-wardrobe-{model,view}.ts`, `src/app/garage-dressing.ts`, `src/render/riders/piece-framing.ts`, `src/composition/progress-kit.ts`, les trois fichiers de langue. Create `tools/e2e/scenarios/kit-course.cjs`, une entrée de nouveauté. Modify `tools/e2e/impact.cjs`, `tools/e2e/README.md`.

**Interfaces:**
- Consumes: tâches 4 et 6.
- Produces: sous-menu `[['helmet', 'Couleur'], ['capmodel', 'Modèle']]` en course (origine de `capmodel` : « Casquette ») ; case verrouillée `data-piece="<id>"`, `aria-disabled="true"`, mention `tr('Niveau {level}')`, sans effet au toucher ; `partyText(level, offer, unlocked)` avec `tr('Débloqué : {name}', { name })`.

- [ ] Tests unitaires (closet-model, garage-wardrobe-model, level-party, piece-framing) : case verrouillée et sa mention, sous-menu en course et pas à vélo, note de fête pour un niveau 3, cadrage `capmodel` sur les zones de coiffe. Ils échouent, implémenter, ils passent.
- [ ] Scénario `kit-course` : au niveau 1, cases verrouillées « Niveau 3 » et « Niveau 12 », aucun `cap-*.glb` demandé au lancement ; carnet semé au niveau 12, les porter, GLB chargé, choix gardé après rechargement, sortie à pied avec capteur simulé ; cibles de 44 px dans l'écran. Bloc dans `impact.cjs`.
- [ ] `design-iteratif` sur les photos et dessins des cases. Nouveauté `new`, titre « Visière et bob à gagner ».
- [ ] Vérifications locales, commit, pousser, PR 2.

## Lot 3 : Fusée et Céleste

### Task 8: Les zones et les modèles des chaussures

**Files:** Modify `asset-contract.ts`, `region-material.ts` (`finishesOf`, `FOLLOWS`), `tools/assets/running-shoe.ts` et son test, `build.ts`, `src/assets/runner*.glb`, `src/assets/shoes.glb`. Create `tools/assets/pro-shoe.ts`, son test, `src/assets/shoe-{rocket,sky}.glb`.

**Interfaces:**
- Produces: zones `runSole`, `runTrim` (suit `jerseyAlt`), `runLiner` pour la chaussure d'origine ; `proUpper` (couleur de chaussure, comme `runUpper`), `proFoam`, `proSole`, `proTrim` (suit `jerseyAlt`), `proFixed` (blanche, peinte : capsules orange, liseré rouge, doublure) ; `buildShoes(out: string, model: 'rocket' | 'sky')` → nœuds `gear_l`, `gear_r` dans le repère de `foot_l`, `foot_r`, placés comme `shoe()` d'`avatar.ts`.

- [ ] Tests : Fusée ≤ 41 500 et Céleste ≤ 39 000 triangles par chaussure ; semelle au même sol que la chaussure d'origine (± 2 mm) ; le pied du corps ne dépasse pas ; chaque face des rubans latéraux regarde dehors ; la chaussure d'origine n'a plus ni `sole`, ni `jerseyAlt`, ni `liner`.
- [ ] Ils échouent ; porter `shoes.ts` (designs, `fine`, orientation des rubans) ; régénérer ; tests verts. Commit.

### Task 9: Porter les chaussures

**Files:** Modify `pieces.ts`, `gear-assets.ts`, `gear-swap.ts`, `piece-studio.ts`, `piece-framing.ts`, `closet-model.ts`, `piece-art-shoe.ts`, `kit-course.cjs`, fichiers de langue. Create une entrée de nouveauté.

**Interfaces:**
- Produces: `chaussure-fusee` (7, « Fusée »), `chaussure-celeste` (18, « Céleste ») ; sous-menu `[['shoe', 'Couleur'], ['shoemodel', 'Modèle']]` en course (origine : « Origine ») ; zones cachées sous d'autres chaussures : `runUpper`, `runFoam`, `runSole`, `runTrim`, `runLiner`.

- [ ] Tests : `GearSwap` pose un maillage sur chaque pied et cache les cinq zones ; la photo d'une chaussure cadre le pied droit seul (le studio lit l'os parent d'un maillage non déformé). Ils échouent, implémenter, ils passent.
- [ ] Étendre `kit-course` aux niveaux 7 et 18. `design-iteratif` : foulée à pied, le pied ne traverse jamais, photos, deux personnages.
- [ ] Mesurer triangles et temps d'image (sortie à pied seul et avec des coureurs autour, avant/après). Baisse de cadence sensible (plus de 10 %) : le dire à Tom avec les chiffres avant la PR.
- [ ] Nouveauté `new`, titre « Deux chaussures de compétition à gagner ». Vérifications, commit, pousser, PR 3.
