# Barre de niveau pendant la sortie : Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** montrer le niveau en haut du bloc central du HUD, à jour en roulant, et fêter chaque passage (feu d'artifice, confettis, les trois pièces du niveau).

**Architecture:** la sortie tenue en mémoire sort de `RideKeeper` toutes les 5 s, sans écriture de plus ; une fonction pure du domaine en tire le total en direct et les niveaux passés ; `app/LevelWatch` retient ce qui a déjà été fêté ; deux Vues (barre, fête), chargées avec `progress-kit`, affichent.

**Tech Stack:** TypeScript, DOM et canvas 2D sans bibliothèque, Vitest (sans DOM), Playwright (`tools/e2e/`).

**Spec:** [2026-12-23-barre-de-niveau-design.md](../specs/2026-12-23-barre-de-niveau-design.md)

## Global Constraints

- Couches `shared < domain < infra < app < ui, render` ; rien dans `src/main.ts` ; branchement dans `src/composition/`.
- À vélo seulement ; trainer simulé : barre immobile. Choix de la pièce à l'arrivée, rien à toucher pendant la fête.
- La fête dure 6 000 ms ; recalcul toutes les 5 s ; carnet écrit et envoyé au rythme d'aujourd'hui (30 s).
- Un défi `atEnd` réussi par la sortie en cours n'ajoute aucun point en route.
- Lancement : budget JS 166 Kio (`npm run budget`), marge d'environ 1 Kio ; tout le neuf passe par `progress-kit`.
- Cinq profils : `desktop`, `mac`, `pixel9`, `iphone13` (844 × 390 plein écran), `ipad`.
- Textes en français, au tutoiement. Commits terminés par les deux lignes d'attribution de la session.

## Review Focus

1. Le compte renvoie des sorties en pleine sortie : la barre saute, **aucune fête** pour des niveaux que la sortie n'a pas passés (tâche 2).
2. Toutes les pièces du catalogue sont déjà prises : la carte montre le niveau seul, sans « À choisir à l'arrivée » (tâche 4).
3. La sortie s'arrête pendant la fête, ou avec une fête en attente : elle disparaît et ne revient pas à la sortie suivante (tâche 4).
4. Un carrefour est annoncé au moment du passage : la fête attend qu'il soit passé, sans le cacher (tâche 4).
5. Un défi jugé à l'arrivée (`pi` : 31,40 à 31,42 km) est rempli en cours de route : ni points, ni niveau (tâche 1).

---

### Task 1: Le total en direct (domaine)

**Files:**
- Create: `src/domain/progress/live-level.ts`
- Test: `src/domain/progress/live-level.test.ts`

**Interfaces:**
- Consumes: `progressionOf`, `levelAt`, `levelStart`, `rideFixture`.
- Produces: `liveLevel(past: readonly RideEntry[], current: RideEntry | undefined, loops: readonly CourseLoop[], challenges?: readonly Challenge[]): { level: Level; passed: number[] }`. `passed` : les niveaux que les points de `current` ont fait franchir, croissants. `challenges` sert aux tests (défaut `CHALLENGES`) ; `progressionOf` et `rewardsOf` gardent leur comportement, `progressionOf` reçoit ce troisième paramètre facultatif.

- [ ] **Step 1: tests** (défis passés vides sauf au dernier)
  - `sans sortie en cours : le total du carnet, rien de passé` : past = 1 sortie `load: 99` → `level {level: 1, into: 99, span: 100}`, `passed []`.
  - `la sortie en cours fait passer un niveau` : past `load: 99` jour 1, current `load: 5` jour 2 → `level.level 2`, `level.into 4`, `passed [2]`.
  - `deux niveaux d'un coup` : past `load: 99`, current `load: 150` (total 249, seuils 100 et 230) → `passed [2, 3]`.
  - `la version écrite au carnet de la sortie en cours est remplacée` : past contient `r2` avec `load: 3`, current `r2` avec `load: 5` → `into 4`.
  - `une sortie simulée ne compte pas` : current `simulated: true` → `passed []`, niveau du passé.
  - `un défi jugé à l'arrivée n'ajoute rien en route` : un défi d'essai `atEnd: true` réussi par `current` → même résultat que sans lui ; le même réussi par une sortie passée compte.
- [ ] **Step 2:** `npx vitest run src/domain/progress/live-level` → échec (module absent).
- [ ] **Step 3:** implémenter. `rides = past` sans l'`id` de `current`, plus `current`. Bonus retiré = gains `challenge` de la sortie en cours dont le défi est `atEnd`. Total = `scored.at(-1).total - bonus` ; `before` = `totalBefore` de la sortie en cours, `after` = `before + points - bonus`.
- [ ] **Step 4:** `npx vitest run src/domain/progress` → tout passe.
- [ ] **Step 5:** commit « feat: le niveau en direct, sortie en cours comprise ».

### Task 2: Toutes les 5 secondes, et chaque niveau une fois (app)

**Files:**
- Modify: `src/app/ride-keeper.ts`, `src/app/ride-keeper.test.ts`
- Create: `src/app/level-watch.ts`, `src/app/level-watch.test.ts`

**Interfaces:**
- Consumes: `liveLevel` (tâche 1).
- Produces:
  - `LIVE_EVERY_S = 5` et `RideKeeperDeps.live?: (entry: RideEntry) => void`, appelé toutes les 5 secondes comptées dès `MIN_PEDALING_S`, sans appeler `save`.
  - `class LevelWatch { constructor(deps: { past: () => readonly RideEntry[]; loops: readonly CourseLoop[] }); update(current: RideEntry | undefined): { level: Level; fresh: number[] } }` ; `fresh` : les niveaux de `passed` pas encore rendus.

- [ ] **Step 1: tests**
  - keeper `montre la sortie toutes les 5 s sans l'écrire` : après `pedal(45)`, `live` a reçu des `movingS` `[30, 35, 40, 45]` et `save` une seule entrée (30).
  - watch `rend un niveau passé une seule fois` : deux `update` de la même sortie → `[2]` puis `[]`.
  - watch `ne fête pas ce que le compte apporte` : `past` change entre deux `update` (une sortie `load: 500` d'un jour d'avant arrive) → `level.level` monte, `fresh []`.
- [ ] **Step 2:** `npx vitest run src/app/ride-keeper src/app/level-watch` → échec.
- [ ] **Step 3:** implémenter ; `LevelWatch` garde un `Set<number>` des niveaux rendus.
- [ ] **Step 4:** même commande → tout passe.
- [ ] **Step 5:** commit « feat: la sortie en cours se montre toutes les 5 s ».

### Task 3: La barre dans le bloc central, et son branchement

**Files:**
- Create: `src/ui/progress/level-bar.ts`, `src/ui/progress/level-bar.css`, `src/ui/progress/level-bar.test.ts`
- Modify: `src/ui/ride/hud.css`, `src/ui/progress/challenge-banner.css`, `src/composition/{wiring,progress,progress-kit,ride-log-kit}.ts`

**Interfaces:**
- Consumes: `LevelWatch`, `RideKeeperDeps.live`.
- Produces:
  - `barText(level: Level): { from: string; to: string; left: string; share: number }`
  - `class LevelBar { constructor(panel: HTMLElement); show(level: Level): void }`, insérée en tête de `.hud-center`, racine `.hud-level` avec `role="progressbar"` et `data-lv="from|fill|to|left"`. Quand le niveau monte, la barre se remplit à 100 % pendant `FILL_MS = 600` (exporté), puis montre le nouveau.
  - `Wiring.progressTally: (entry: RideEntry) => void`

- [ ] **Step 1: test** `barText({level: 4, into: 152, span: 190})` → `{ from: 'Niv. 4', to: 'Niv. 5', left: '38 pts', share: 0.8 }` ; `into: 189` → `left: '1 pt'`.
- [ ] **Step 2:** `npx vitest run src/ui/progress/level-bar` → échec.
- [ ] **Step 3:** implémenter la Vue. CSS :
  - `.hud[data-sport='run'] .hud-level { display: none }` ;
  - version téléphone : la barre en rangée 1 de la grille du bloc central, les rangées actuelles décalées d'une ;
  - `--hud-lv` = hauteur ajoutée par la barre (0 en course), ajoutée à tous les `top` de `.hud-message`, `.hud-junction`, `.hud-challenge` ;
  - couleurs prises aux jetons `--hud-*`, remplissage ocre de l'anneau (`#FFE45C → #FF9F00`) ; transitions coupées sous `prefers-reduced-motion`.
- [ ] **Step 4:** brancher.
  - `ride-log-kit` : `live: (entry) => w.progressTally(entry)` ; `simulated` devient faux aussi quand `window.__moulinetteSimulatedCounts` est vrai (essais de bout en bout, comme `__moulinetteDrawEveryMs`).
  - `progress.ts` transmet à `kit.tally(entry)`.
  - `progress-kit` : `past` = `rides.list()` gardé en mémoire, vidé par `refresh()` ; garder la dernière entrée tant que la sortie dure ; `tally` et `refresh` peignent la barre par `watch.update` ; à l'arrêt (`rideSession` `stopped`), oublier l'entrée et revenir au total du carnet.
- [ ] **Step 5:** `npm run typecheck && npm run lint && npm test` → tout passe.
- [ ] **Step 6:** commit « feat: barre de niveau dans le HUD ».

### Task 4: La fête

**Files:**
- Create: `src/ui/progress/{party-queue,fireworks-model,level-party}.ts`, `level-party.css`, `party-queue.test.ts`, `fireworks-model.test.ts`
- Modify: `src/composition/progress-kit.ts`

**Interfaces:**
- Consumes: `fresh` de `LevelWatch`, `offerAt`, `pieceArt`, `swatchOf`, `FILL_MS`.
- Produces:
  - `PARTY_MS = 6000` ; `class PartyQueue<T> { constructor(deps: { show: (item: T) => void; hide: () => void; busy: () => boolean; delayMs: number; ms: number }); push(items: readonly T[]): void; clear(): void }` : une à la fois ; attend `delayMs`, puis tant que `busy()` (revu toutes les 500 ms).
  - `class Fireworks { constructor(opts: { width: number; height: number; bursts: number; confetti: number; random?: () => number }); step(dtS: number): readonly Spark[]; get done(): boolean }`
  - `partyText(level: number, offer: readonly Piece[]): { title: string; note: string }`
  - `setupLevelParty(hud: HTMLElement, deps: { wardrobeOffer: (level: number) => readonly Piece[]; busy: () => boolean; light: boolean; reducedMotion: () => boolean }): { show(levels: readonly number[]): void; clear(): void }`

- [ ] **Step 1: tests**
  - queue, avec `vi.useFakeTimers()` : deux éléments passent l'un après l'autre (6 000 ms chacun) ; `busy` vrai retarde `show` jusqu'à ce qu'il soit faux ; `clear()` pendant l'un cache et vide la file ; après `clear()`, un nouveau `push` marche.
  - fireworks : avec `random: () => 0.5`, des particules après `step(0.1)` ; `done` vrai après 60 pas de 0,1 s ; jamais plus de `bursts × 60 + confetti` particules.
  - `partyText(5, troisPièces)` → `{ title: 'Niveau 5 !', note: 'À choisir à l’arrivée' }` ; `partyText(5, [])` → `note: ''`.
- [ ] **Step 2:** `npx vitest run src/ui/progress/party-queue src/ui/progress/fireworks-model` → échec.
- [ ] **Step 3:** implémenter les deux modèles, puis la Vue : un canvas plein HUD et une carte (`role="status"`, classes `.hud-party`, `.hp-canvas`, `.hp-card`, `.hp-piece`), `pointer-events: none`. La carte tient entre le bloc central et le bandeau du bas, à droite du panneau de gauche, sous le bandeau de défi. `light` : 4 gerbes et 60 confettis, canvas à densité 1 ; sinon 6 et 140. `reducedMotion` : carte seule, sans canvas ni animation. La boucle `requestAnimationFrame` s'arrête et le canvas est retiré à la fin.
- [ ] **Step 4:** brancher dans `progress-kit` : `party.show(fresh)` après chaque `tally` ; `busy` = le panneau `[data-h="junction"]` est visible ; `light` = `w.quality === 'low'` ; `clear()` à `stopped`.
- [ ] **Step 5:** `npm run typecheck && npm run lint && npm test` → tout passe.
- [ ] **Step 6:** commit « feat: feu d'artifice au passage d'un niveau ».

### Task 5: Cinq appareils, nouveauté, docs

**Files:**
- Create: `tools/e2e/scenarios/levelup.cjs`, `src/domain/whatsnew/catalog/2026-12-23-niveau-en-roulant.ts`
- Modify: `tools/e2e/impact.cjs`, `tools/e2e/durations.json`, `docs/design/{hud,progression}.md`

- [ ] **Step 1: scénario `levelup`** (pages par `openPage`, `__moulinetteSimulatedCounts`, carnet de 3 sorties `load: 30` aux petits meilleurs, soit 90 points ; le record sur 5 s, +25, fait passer le niveau 2 à 30 s), qui vérifie :
  - avant le départ : `.hud-level` visible dans `.hud-center`, `from` « Niv. 1 », `left` « 10 pts » ;
  - en moins de 60 s de sortie : `.hud-party` visible, « Niveau 2 ! », 3 `.hp-piece` ; carte entière à l'écran, sans recouvrir `.hud-center`, `.hud-left`, `.hud-bottom`, `.hud-challenge`, `#ride-menu-open`, `#near` ; capture ;
  - 8 s plus tard : plus de fête ni de canvas, `from` « Niv. 2 », et pas de seconde fête dans les 15 s ;
  - seconde page avec `reducedMotion: 'reduce'` : carte sans `.hp-canvas` ;
  - course à pied choisie au garage : `.hud-level` invisible ; aucune erreur de page.
- [ ] **Step 2:** déclarer le scénario dans `impact.cjs` (mêmes chemins que `progress`, plus `src/app/{level-watch,ride-keeper}.ts`, `src/ui/ride/hud*`) et `durations.json` ; `npx vitest run tools/e2e` → passe.
- [ ] **Step 3:** `npm run e2e -- levelup --profile all` et `npm run e2e -- progress --profile all` → les cinq passent ; regarder les captures de `.e2e/` sur `iphone13` et `desktop`.
- [ ] **Step 4: nouveauté** : `kind: 'new'`, `title: 'Ton niveau en roulant'`, `text: 'Une barre te montre en pleine sortie ce qui manque pour le niveau suivant, et un feu d’artifice le fête dès que tu le passes.'`, `icon: 'layers'`, `featured: true` ; `npx vitest run src/domain/whatsnew` → passe.
- [ ] **Step 5: docs** : dans `hud.md`, la ligne « Centre », une ligne « Fête de niveau » dans le tableau des panneaux et une décision datée ; dans `progression.md`, un paragraphe « Pendant la sortie ».
- [ ] **Step 6:** `npm test && npm run lint && npm run build && npm run budget` → tout passe.
- [ ] **Step 7:** commit « test, docs: barre de niveau sur les cinq appareils », puis `git push`.
