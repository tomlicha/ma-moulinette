# Vitrine des défis (PR 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remplacer l'étagère à trophées du garage par une vitrine murale vitrée, une place par défi, qu'on approche pour lire ses défis dans un panneau.

**Architecture:** Un modèle pur (`domain/garage/showcase.ts`) dit quoi poser à chaque place et où ; la pièce 3D construit la vitrine et pose les places ; une classe d'application (`app/garage-showcase.ts`) mène l'ouverture (marche, caméra, place choisie, panneau) comme `GarageDressing` le fait pour le vestiaire ; la Vue du panneau et les boutons des places sont chargés à la première ouverture (CSS hors lancement).

**Tech Stack:** TypeScript, three.js `three/webgpu` 0.186, Vitest, Playwright (tools/e2e, 5 profils), Vite.

**Spec:** `docs/superpowers/specs/2026-12-15-vestiaire-garage-design.md` (section « La vitrine des défis (PR 2) »).

## Global Constraints

- Couches `shared < domain < infra < app < ui, render < composition` (ESLint) ; rien dans `main.ts` ; une classe, une responsabilité, un test à côté ; pas d'environnement DOM en test : on teste des modèles purs.
- Tests depuis PowerShell : `Set-Location C:\Users\Tom\projects\zwift-2-vestiaire; npx vitest run <chemin>`.
- Budget de lancement : JS 166 Kio, CSS 30 Kio gzip (à 165,1 / 29,8 avant ce lot) : le CSS de la vitrine est chargé avec sa Vue, pas au lancement.
- **Choix de Tom (15/12/2026) : variante A compacte** — vitrine murale au-dessus du tableau, de la largeur du tableau (pas élargie au-dessus de l'affiche), deux rangées.
- Une place par défi (22 aujourd'hui ; le nombre suit le catalogue). Réussi : coupe dorée (légendaire), argentée (rare), médaille (ordinaire). Caché : forme voilée et « ? ». Elle brille d'autant plus qu'elle est remplie.
- La toucher : il s'approche et la regarde ; la caméra monte vers elle ; panneau « Défis », « 6 sur 22 », la place choisie (énigme et barre si caché, nom, date, pièce et points si réussi). Toucher une place la met en avant (elle s'éclaire). Clavier : flèches entre les places.
- Entrées : la vitrine ; « Défis » de la Progression quand le garage est là. Sans garage (ancien menu, pas de 3D, `data-garage='failed'`) : l'écran actuel, inchangé ; le repli en rangée de boutons montre « Vitrine ».
- Pas de voile ; un toucher bref sur la scène hors de la vitrine ferme (même règle que le vestiaire).
- L'ancien menu cache les panneaux du garage par leur id (`home.css`, règle `[data-home=classic]`) : tout nouveau panneau ou hôte s'y ajoute.
- E2e sur cinq profils (desktop, mac, pixel9, iphone13, ipad), iPhone 844 × 390 plein écran, rien ne dépasse de l'écran.
- Nouveautés : une entrée `new`, « La vitrine de tes défis ».

## Review Focus

- Le catalogue gagne un défi (23) : une troisième rangée, toutes les places restent dans la vitrine — test `placeBoxes(23)` (Task 1).
- Une sortie arrive d'un autre appareil pendant que la vitrine est ouverte : places et panneau suivent, la place choisie reste la même (par id) — test `refresh` (Task 3).
- La vitrine s'ouvre alors que le vestiaire est ouvert (ou l'inverse) : un seul à la fois, l'autre se ferme d'abord — test dans `garage-showcase.test.ts` via `onOpen` des panneaux (Task 5, e2e).
- Départ, changement d'adresse ou scène cachée vitrine ouverte : elle se ferme, les boutons des places disparaissent, la caméra revient — étape e2e (Task 6).
- Téléphone 844 × 390 : panneau et vitrine tiennent, les places restent touchables (‹ › dans le panneau en plus) — étape e2e iphone13 (Task 6).

---

### Task 1: Le modèle de la vitrine

**Files:**
- Create: `src/domain/garage/showcase.ts`, `src/domain/garage/showcase.test.ts`
- Delete: `src/domain/garage/trophies.ts` (et son test s'il existe)
- Modify: `src/domain/garage/layout.ts` (`trophies` → `showcase` dans `GarageObject` et `OBJECTS`)

**Interfaces:**
- Produces:
  - `type PlaceKind = 'gold' | 'silver' | 'medal' | 'hidden'`
  - `interface ShowcasePlace { id: string; kind: PlaceKind }`
  - `interface Showcase { places: ShowcasePlace[]; done: number; total: number; glow: number }` (`glow` = done / total, 0 sans défi)
  - `showcaseOf(states: readonly ChallengeState[]): Showcase` — dans l'ordre du catalogue
  - `showcaseLabel(s: Showcase): string`
  - `SHOWCASE_COLS = 11` ; `placeBoxes(total: number): Box[]` — une boîte par place dans `OBJECTS.showcase`, rangée 0 en haut, de gauche à droite
  - `stepPlace(index: number, key: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown', total: number): number`
  - `OBJECTS.showcase = { min: [-1.43, 1.93, -2], max: [-0.23, 2.41, -1.8] }`

- [ ] **Step 1: Tests**

```ts
it('une place par défi, dans l’ordre : légendaire réussi → or, rare → argent, ordinaire → médaille, sinon caché', ...)
  // états fabriqués : [legendary done, rare done, common done, common pas fait]
  expect(showcaseOf(states).places.map((p) => p.kind)).toEqual(['gold', 'silver', 'medal', 'hidden']);
  expect(showcaseOf(states)).toMatchObject({ done: 3, total: 4, glow: 0.75 });
it('vide : rien de réussi, glow 0 ; sans défi du tout, glow 0', ...)
it('libellé', ...)
  expect(showcaseLabel({ done: 6, total: 22, ... })).toBe('La vitrine : 6 défis sur 22');
  expect(showcaseLabel({ done: 1, total: 22, ... })).toBe('La vitrine : 1 défi sur 22');
  expect(showcaseLabel({ done: 0, total: 0, ... })).toBe('La vitrine : tes défis');
it('22 places : deux rangées de 11, toutes dans la vitrine, sans chevauchement', ...)
it('23 places : une troisième rangée, toujours dans la vitrine', ...)
it('flèches : droite/gauche d’une place, haut/bas d’une rangée, bloquées aux bords', ...)
  expect(stepPlace(0, 'ArrowLeft', 22)).toBe(0);
  expect(stepPlace(10, 'ArrowRight', 22)).toBe(11);
  expect(stepPlace(3, 'ArrowDown', 22)).toBe(14);
  expect(stepPlace(14, 'ArrowDown', 22)).toBe(14);
  expect(stepPlace(14, 'ArrowUp', 22)).toBe(3);
  expect(stepPlace(21, 'ArrowRight', 22)).toBe(21);
```

- [ ] **Step 2: Run** `npx vitest run src/domain/garage/showcase.test.ts` — Expected: FAIL (module absent).
- [ ] **Step 3: Implement** `showcase.ts`; `trophies` → `showcase` dans `layout.ts` ; suivre les erreurs de `tsc` (garage-spots, garage-kit, garage-view, garage-room) en renommant seulement (la 3D change en Task 2).
- [ ] **Step 4: Run** `npx vitest run src/domain/garage` et `npx tsc --noEmit -p .` — Expected: PASS, 0 erreur.
- [ ] **Step 5: Commit** « Vitrine : le modèle des places ».

### Task 2: La vitrine en 3D et sa caméra

**Files:**
- Modify: `src/render/garage/garage-room.ts` (retirer l'étagère, `trophiesOf`, l'essai `__vitrine` ; construire la vitrine ; `setShowcase`), `src/render/garage/garage-view.ts` (`setShowcase`, `placeRects`, `highlight`), `src/render/garage/garage-camera.ts` (cadrage `showcase`)
- Test: `src/render/garage/garage-room.test.ts`, `src/render/garage/garage-camera.test.ts`

**Interfaces:**
- Consumes: `Showcase`, `placeBoxes`, `OBJECTS.showcase` (Task 1)
- Produces:
  - `GarageRoom.setShowcase(s: Showcase): void` ; `GarageRoom.highlight(index: number | undefined): void`
  - `GarageView.setShowcase(s: Showcase)`, `GarageView.highlight(index: number | undefined)`, `GarageView.placeRects(): (ScreenRect | null)[]`
  - `GarageFocus = 'room' | 'rider' | 'bike' | 'showcase'` ; `focusFrame(aspect, 'showcase', at, freeShare)` cadre `OBJECTS.showcase`

Vitrine (rendus approuvés, `tools/preview/essais/vitrine.ts` variante `mur`, largeur réduite à `OBJECTS.showcase`) : caisse bois `0xa0805a`, fond bleu de la penderie `0x3f7f9f` (émissif `0x0d2633`), façade et tablette en verre (`opacity 0.1`, sans écriture de profondeur), rampe de lumière dont l'émissif vaut `0.25 + 0.75 × glow`. Coupes et médailles comme l'essai (or émissif `0x5a3a00`, argent, bronze) ; caché : icosaèdre `0x9aa1ad` et plaque « ? ». La caisse rejoint `mergeStatic` ; les places restent un groupe à part (remplacé à chaque `setShowcase`, géométries libérées). Place mise en avant : un fond lumineux `0xffe2a0` derrière elle.

- [ ] **Step 1: Tests**

```ts
it('la vitrine tient dans OBJECTS.showcase', ...)            // boîte englobante de la caisse ⊂ OBJECTS.showcase (+1 cm)
it('setShowcase pose un objet par place, et les remplace', ...) // 22 puis 23 places → 22 puis 23 enfants dans le groupe des places
it('highlight éclaire une seule place, undefined n’en éclaire aucune', ...)
it('cadrage vitrine : tous les coins dans la part libre, la vitrine prend au moins 60 % de sa largeur', ...) // aspect 1280/800 freeShare 0.62, et 844/390 freeShare 0.5
```

- [ ] **Step 2: Run** `npx vitest run src/render/garage` — Expected: FAIL.
- [ ] **Step 3: Implement** ; `placeRects()` projette `placeBoxes(total)` comme `rects()`.
- [ ] **Step 4: Run** `npx vitest run src/render/garage` — Expected: PASS ; capture `tools/preview/essais/shoot-vitrine.cjs` (plan, iphone, proche) regardée à l'œil.
- [ ] **Step 5: Commit** « Vitrine : la vitrine murale remplace l'étagère ».

### Task 3: GarageShowcase (app)

**Files:**
- Create: `src/app/garage-showcase.ts`, `src/app/garage-showcase.test.ts`

**Interfaces:**
- Consumes: `stepPlace` (Task 1), `ChallengeState`
- Produces:
  - `interface ShowcaseState { states: readonly ChallengeState[]; selected: number }`
  - `interface ShowcaseDeps { states(): readonly ChallengeState[]; stage: { visit(spot: 'board'): void; leave(): void }; view: { setFocus(f: 'room' | 'showcase'): void; highlight(i: number | undefined): void }; panel: { show(s: ShowcaseState): void; hide(): void } }`
  - `class GarageShowcase { isOpen; open(id?: string); select(i: number); step(key); refresh(); close() }`

- [ ] **Step 1: Tests**

```ts
it('ouvrir : il va au tableau, la caméra monte à la vitrine, la place choisie s’éclaire, le panneau s’ouvre', ...)
  // calls === ['visit board', 'focus showcase', 'highlight 1', 'show 1'] avec le premier défi « à mi-chemin » en 1
it('sans défi à mi-chemin : la première place', ...)
it('ouvrir sur un défi (id) : sa place', ...)
it('toucher une place : elle s’éclaire, le panneau la montre', ...)
it('flèches : la place voisine', ...)
it('le carnet change vitrine ouverte : même défi choisi, panneau à jour', ...)
it('fermer : caméra au garage, plus rien d’éclairé, il revient, panneau caché ; deux fois sans effet', ...)
it('rien ne bouge vitrine fermée (select, step, refresh)', ...)
```

- [ ] **Step 2: Run** `npx vitest run src/app/garage-showcase.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** ; `close()` met `isOpen` à faux avant `panel.hide()` (le panneau qui se cache rappelle `close`).
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** « Vitrine : la mise en scène (ouvrir, choisir, fermer) ».

### Task 4: Le panneau et les boutons des places (ui)

**Files:**
- Create: `src/ui/home/garage-showcase-model.ts` (+ test), `src/ui/home/garage-showcase-view.ts`, `src/ui/home/garage-showcase.css`
- Modify: `index.html` (`aside#garage-showcase.garage-panel[data-side=right][data-scrimless]` avec `garage-showcase-kicker`, `garage-showcase-title`, `garage-showcase-body` ; `div#garage-places.garage-places` dans la scène), `src/ui/home/garage-panels.ts` (`'showcase'` → `garage-showcase`), `src/ui/home/garage-spots.ts` (`showcase: { label: 'La vitrine : tes défis', tag: 'Vitrine', always: true }`), `src/ui/home/home.css` (seulement la règle de l'ancien menu : `#garage-showcase, .garage-places`)

**Interfaces:**
- Consumes: `ShowcaseState` (Task 3), `challengeCard`, `doneCount` (`ui/progress/closet-model.ts`)
- Produces:
  - `showcasePanel(s: ShowcaseState): { kicker: 'Défis'; title: string; card: ChallengeCard; places: { id: string; kind: PlaceKind; label: string; pressed: boolean }[] }`
  - `class GarageShowcaseView { constructor(body, heading, placesHost, signals: { select(i): void; step(key): void; close(): void }); render(s: ShowcaseState); place(rects: (ScreenRect | null)[]); hide() }`

- [ ] **Step 1: Tests (modèle)**

```ts
it('titre « 6 sur 22 », sur-titre « Défis »', ...)
it('place réussie : nom, « Réussi le … », pièce gagnée et points', ...)
it('place cachée : énigme, « Récompense cachée » ; à mi-chemin : barre et compte', ...)
it('libellés des places : « L’aube, réussi » / « Défi caché : <énigme> » ; seule la choisie est pressée', ...)
```

- [ ] **Step 2: Run** `npx vitest run src/ui/home/garage-showcase-model.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** modèle, Vue (boutons des places posés sur leurs rectangles, flèches du clavier sur une place → `step`, ‹ › dans le panneau → `step('ArrowLeft'|'ArrowRight')`) et CSS (importé par la Vue).
- [ ] **Step 4: Run** `npx vitest run src/ui/home` — Expected: PASS.
- [ ] **Step 5: Commit** « Vitrine : le panneau des défis ».

### Task 5: Branchement (composition) et Progression

**Files:**
- Modify: `src/composition/garage-kit.ts`, `src/composition/progress-kit.ts`, `src/composition/wiring.ts` (`openGarageShowcase?: (id?: string) => boolean`)

**Interfaces:**
- Consumes: Tasks 2–4.

Toucher la vitrine (ou sa pastille) : `showcase.open()` ; la Vue et son CSS se chargent à la première ouverture. `progressChanged` : `setShowcase` + `showcase.refresh()`. `hashchange`, scène cachée, départ : `showcase.close()`. Ouvrir la vitrine ferme le vestiaire et inversement (panneaux : `onOpen`). Le capteur de touchers sert aussi à la vitrine : un toucher bref hors de `rects().showcase` ferme ; les boutons des places passent au-dessus de lui. Les places suivent la scène à chaque image (`frameHooks`). Progression : « Défis » (`openCloset('challenges')`) et `w.challenges.open` ouvrent la vitrine du garage si `w.openGarageShowcase?.()` réussit (la Progression se ferme), sinon l'écran actuel.

- [ ] **Step 1:** `npx tsc --noEmit -p .` après branchement — Expected: 0 erreur ; `npx vitest run src/composition src/app` PASS.
- [ ] **Step 2:** Essai à la main (capture Playwright desktop + iPhone) : ouvrir, toucher une place, flèches, fermer par un toucher à gauche, « Défis » depuis la Progression.
- [ ] **Step 3: Commit** « Vitrine : branchée au garage et à la Progression ».

### Task 6: E2e, perf, nouveautés

**Files:**
- Modify: `tools/e2e/scenarios/garage.cjs`, `tools/e2e/scenarios/progress.cjs`, `docs/performance.md`
- Create: `src/domain/whatsnew/catalog/2026-12-15-vitrine-defis.ts`

- [ ] **Step 1: garage.cjs** — une sortie au carnet partie à 5 h (`startMinute: 300`, défi « L’aube » réussi). Étapes : vitrine touchée → panneau `garage-showcase` ouvert, tient dans l'écran, titre « 1 sur 22 », 22 places visibles dans l'écran ; place `aube` touchée → pressée, panneau « L’aube » ; flèche droite → place suivante, « Défi caché » ; toucher à gauche → fermée, places cachées ; vitrine rouverte puis `#sortie` → au retour fermée ; ancien menu : `#garage-showcase` dans `garageLeft`.
- [ ] **Step 2: progress.cjs** — garage prêt : « Défis » ouvre `garage-showcase` et ferme la Progression ; ancien menu : l'écran actuel (inchangé).
- [ ] **Step 3: Perf** — garage au repos avant / après (même méthode que la penderie, avec synchronisation verticale), carte dans `docs/performance.md`.
- [ ] **Step 4: Nouveauté** — `kind: 'new'`, titre « La vitrine de tes défis », texte : ce que le cycliste y gagne ; `npx vitest run --experimental.fsModuleCache=false src/domain/whatsnew` PASS.
- [ ] **Step 5:** suite entière, `tsc`, `eslint src`, `npm run build`, `npm run budget` — tout vert.
- [ ] **Step 6: Commit** « Vitrine : e2e, mesures, nouveauté ».
