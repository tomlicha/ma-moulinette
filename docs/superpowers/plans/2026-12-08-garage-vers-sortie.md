# Du garage à la route : plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** « Rouler » fait sortir le personnage du garage avec son vélo et l'amène sur la route, sortie lancée, en un seul mouvement continu, sans écran de chargement.

**Architecture:** Deux scènes, comme aujourd'hui (approche A). Une classe de relais, `GarageDeparture` (`src/app/`), mène le départ : elle presse la construction du monde, fait marcher le personnage jusqu'à la porte, attend **monde prêt ET premier coup de pédale**, déclenche la sortie du garage, monte un calque blanc, passe sur l'écran Sortie pendant le blanc, puis redescend la lumière. La caméra du garage finit exactement sur la pose de départ de la caméra de poursuite (`ChaseStart`, calculée par la vue de la route). Sans trajet (mouvements réduits, appareil qui peine, ancien menu), le relais attend le monde puis fait seulement le fondu.

**Tech Stack:** TypeScript, three.js (WebGPU / WebGL2), Vitest (à lancer depuis PowerShell : `npx vitest run <chemin>`), Playwright (`tools/e2e`).

**Spec:** [docs/superpowers/specs/2026-12-08-garage-vers-sortie-design.md](../specs/2026-12-08-garage-vers-sortie-design.md)

## Global Constraints

- Couches `shared < domain < infra < app < ui, render`, vérifiées par ESLint ; **rien dans `src/main.ts`** ; une classe par responsabilité, horloge injectée, un test à côté.
- Le garage quitte la mémoire **après** le blanc, jamais avant (`GarageScene.release`, déclenché par l'écran Sortie qui s'affiche). Rien de nouveau ne reste en mémoire pendant la sortie.
- Budget de lancement **165 Kio** (`npm run budget`) : le code de scène reste dans `garage-kit.ts` et `src/render/garage/` ; seuls `GarageDeparture` et les deux petites vues du départ entrent dans le lancement (l'ancien menu en a besoin).
- Le départ ne démarre **que quand le monde est prêt** (vue construite, compilée, préchauffée). Jamais d'image figée en plein blanc, jamais deux décors superposés en fondu.
- Le personnage **ne pédale pas sur place** en attendant : immobile, un pied à terre.
- `startRide()` / `startRun()` / `startRideBehind()` sont appelés **pendant le blanc**, et la séance éventuelle se comporte comme aujourd'hui après eux.
- Textes de l'application en français, exacts : bouton « Départ… », « Annuler », « Pédale pour partir », « Cours pour partir » (course à pied), « Le monde se prépare… », « En attente de {ami}… ».
- iPhone bord à bord : calque blanc et ligne d'attente respectent `env(safe-area-inset-*)`, pas de carte flottante.
- Une entrée de nouveauté `improved` (pas `featured`) ; après l'avoir ajoutée, `npx vitest run src/domain/whatsnew --experimental.fsModuleCache=false`.
- Travail dans le worktree `C:\Users\Tom\projects\zwift-2-depart`, branche `garage-vers-sortie`. Jamais de `git switch` ni de travail dans `C:\Users\Tom\projects\zwift-2`. Les sous-agents ne poussent pas et n'ouvrent pas de PR.
- Commits terminés par `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` (ou `Claude Sonnet 5.5` pour les tâches d'un sous-agent Sonnet).
- À la fin : `npm run lint`, `npm run typecheck`, `npm test`, `npm run budget`, push par SSH, PR vers `main` (la CI joue les e2e sur les cinq profils). Dire dans la PR que le trajet, le raccord de caméra et l'absence de saccade se vérifient sur l'appareil de Tom.

## Qui fait quoi (demande de Tom)

| Tâche | Modèle |
|---|---|
| 1. `RideView` : monde prêt, pose de départ | Opus |
| 2. `RideViewLoader.whenPrepared` | Opus |
| 3. Premier coup de pédale, première foulée | Opus |
| 4. `GarageDeparture` | Opus |
| 5. Gestes du metteur en scène, `GarageStage` | **Sonnet** (interfaces commitées par Opus d'abord) |
| 6. Scène du garage | Opus pour la caméra (6a), **Sonnet** pour vélo détaché et ciel (6b) |
| 7. Calque blanc, ligne d'attente | **Sonnet** (interfaces commitées par Opus d'abord) |
| 8. Branchement `composition/` | Opus |
| 9. e2e cinq profils, nouveauté, doc | **Sonnet** |

Sous-agent : `general-purpose`, `model: "sonnet"`, l'un après l'autre. Brief complet (worktree, spec, ce plan, la tâche, fichiers à toucher et à ne pas toucher, commande de test, interdiction de pousser / PR / `git switch`). Au retour, Opus relit le diff et relance les tests avant la tâche suivante.

## Review Focus

- **Toucher deux fois « Rouler »**, ou toucher un ami pendant un départ : rien ne repart, un seul départ (test tâche 4 : `start ignoré hors de idle`).
- **Le monde se refait pendant l'attente** (GPU perdu, ou monde de l'ami fixé à l'accord) : le départ attend la nouvelle vue préparée, pas l'ancienne (test tâche 2 : `whenPrepared suit une reconstruction et une perte`).
- **Page cachée ou accueil quitté pendant l'attente** (onglet en arrière-plan, écran Séances) : le départ s'annule proprement ; s'il était déjà en train de sortir, la promesse de la scène se tient quand même (tests tâche 5 : `sleep tient les promesses du départ` ; tâche 8 : `sync()` appelle `departure.cancel()`).
- **Résultats tardifs après « Annuler »** (monde prêt, coup de pédale ou accord de l'ami arrivés après) : rien ne démarre (test tâche 4 : `après Annuler, un monde prêt ou un coup de pédale tardif ne lance rien`).
- **Trainer (ou tapis) déconnecté pendant l'attente** : le départ s'annule avec « Home trainer déconnecté. » au lieu d'attendre un coup de pédale qui ne viendra pas (test tâche 4 : `cancel avec un message` ; branchement tâche 8).

---

### Task 1 : `RideView` — monde prêt et pose de départ (Opus)

**Files:**
- Modify: `src/render/core/ride-feel.ts`, `src/render/ride-view.ts` (`create`, `warmUpWhenIdle`, `follow`)
- Test: `src/render/core/ride-feel.test.ts`

**Interfaces — Produces:**
- `ride-feel.ts` : `CHASE_BACK_M = 4.4`, `CHASE_UP_M = 1.85` (les deux littéraux de `follow()`, qui les utilise désormais) ;
  `interface ChaseStart { backM: number; upM: number; pitchRad: number; fovDeg: number }` ;
  `chaseStart(riderY: number, aheadRoadY: number): ChaseStart` → `backM = CHASE_BACK_M`, `upM = CHASE_UP_M`, `fovDeg = FOV_BASE`, `pitchRad = atan2(lookHeight(riderY, aheadRoadY) - (riderY + CHASE_UP_M), CHASE_BACK_M + LOOK_AHEAD_M)`.
- `RideView.prepared(): Promise<void>` : fait tout de suite la passe de préchauffage si elle n'est pas faite (sans attendre `requestIdleCallback`), se tient quand elle est faite, ou aussitôt si la vue a déjà dessiné. Rejette si la vue est jetée ou perdue avant.
- `RideView.departurePose(): ChaseStart` : `chaseStart` au point courant du trajet (`p.y` et la route `LOOK_AHEAD_M` devant, comme `follow`).
- `RideView.snapCamera(): void` : la prochaine image pose la caméra et le cap exactement (remet `cameraReady` et `headingReady` à faux), sans glisser depuis la pose du préchauffage.

- [ ] **Step 1 : tests de `chaseStart`** dans `ride-feel.test.ts` :

```ts
it('pose de départ de la poursuite : derrière, au-dessus, regard un peu plongeant sur le plat', () => {
  const c = chaseStart(0, 0);
  expect(c).toMatchObject({ backM: 4.4, upM: 1.85, fovDeg: 58 });
  expect(c.pitchRad).toBeCloseTo(Math.atan2(lookHeight(0, 0) - 1.85, 4.4 + 14), 6);
  expect(c.pitchRad).toBeLessThan(0);
});
it('en côte le regard se relève, en descente il plonge', () => {
  expect(chaseStart(10, 12).pitchRad).toBeGreaterThan(chaseStart(10, 10).pitchRad);
  expect(chaseStart(10, 8).pitchRad).toBeLessThan(chaseStart(10, 10).pitchRad);
});
```

- [ ] **Step 2 :** `npx vitest run src/render/core/ride-feel.test.ts` → FAIL (`chaseStart` absent).
- [ ] **Step 3 :** écrire `chaseStart` et les constantes ; `follow()` utilise `CHASE_BACK_M` / `CHASE_UP_M`.
- [ ] **Step 4 :** même commande → PASS.
- [ ] **Step 5 :** dans `ride-view.ts`, garder la promesse de la passe (`warmUpWhenIdle` la crée, `prepared()` la presse en annulant l'attente d'inactivité), écrire `departurePose()` et `snapCamera()`. `npm run typecheck` → aucune erreur.
- [ ] **Step 6 : commit** `feat(sortie): monde prêt et pose de départ de la caméra de poursuite`.

### Task 2 : `RideViewLoader.whenPrepared` (Opus)

**Files:** Modify `src/app/ride-view-loader.ts` ; Test `src/app/ride-view-loader.test.ts`

**Interfaces:**
- Consumes : `RideView.prepared()` (tâche 1).
- Produces : `whenPrepared(): Promise<RideView>` — lance la construction si rien n'est lancé (`start()`, sans presser), se tient avec la vue en place une fois `prepared()` tenue **si elle est toujours la vue en place** ; après `rebuilding` ou `retrying`, attend la suivante ; rejette avec l'erreur d'`unavailable`. Plusieurs appels partagent l'attente.
- Le chargeur retient qu'on l'a pressé : `hurry()` le note, `calm()` l'oublie ; `rebuild()` et la reprise après une perte pressent la nouvelle construction si `rideScreenOpen() || pressé` (aujourd'hui seulement si l'écran Sortie est ouvert, ce qui laisserait le départ attendre une construction lente).

- [ ] **Step 1 : tests** (le `fakeView` du fichier gagne `prepared: vi.fn(() => Promise.resolve())`) :
  - `whenPrepared se tient avec la vue préparée` : la promesse rend la vue, `prepared` appelée une fois.
  - `whenPrepared attend la préparation` : `prepared` retenue par une promesse à la main → pas tenue avant de la résoudre.
  - `whenPrepared suit une reconstruction et une perte` : `rebuild()` pendant la préparation de la vue 1 → rend la vue 2 ; perte du GPU (`onLost`) avant la fin de `prepared` → rend la vue suivante.
  - `whenPrepared rejette quand la vue est indisponible` : `create` rejette une erreur quelconque → rejet avec cette erreur.
  - `pressé depuis l'accueil, une reconstruction reste pressée` : `rideScreenOpen` faux, `hurry()`, puis `rebuild()` → la nouvelle `Background` a reçu `hurry` ; après `calm()` puis `rebuild()` → non.
- [ ] **Step 2 :** `npx vitest run src/app/ride-view-loader.test.ts` → FAIL.
- [ ] **Step 3 :** écrire `whenPrepared` à partir des événements `ready` / `rebuilding` / `retrying` / `unavailable` et de `view`.
- [ ] **Step 4 :** même commande → PASS.
- [ ] **Step 5 : commit** `feat(sortie): attendre une vue prête et préchauffée`.

### Task 3 : premier coup de pédale, première foulée (Opus)

**Files:**
- Modify: `src/app/auto-start.ts` ; Test `src/app/auto-start.test.ts`
- Create: `src/app/first-stride.ts` ; Test `src/app/first-stride.test.ts`

**Interfaces — Produces:**
- `AutoStart.watchFirstStroke(cb: () => void): () => void` : `cb` une seule fois à la prochaine mesure avec `powerW > 0` ou `cadenceRpm > 0` (même test que `onMeasurement`, mis dans une fonction privée commune), **quels que soient** `armed` et l'écran ; rend le désabonnement. Ne démarre ni sortie ni séance.
- `FirstStride` : `constructor(deps: { reading(): StartSigns; setInterval(cb: () => void, ms: number): unknown; clearInterval(id: unknown): void })`, `watch(cb: () => void): () => void` — sonde `reading()` toutes les `STRIDE_POLL_MS = 250` ms dans un `RunStartDetector` neuf (`dtS = 0.25`), appelle `cb` une fois quand il rend `true`, puis s'arrête. Chargé à part avec les capteurs de course (import dynamique en tâche 8), pas dans le lancement.

- [ ] **Step 1 : tests** :
  - `watchFirstStroke prévient au premier coup de pédale, même désarmé et hors de l'écran Sortie` : `rideScreenOpen: () => false`, non armé ; `onMeasurement({ powerW: 0 })` → rien ; `onMeasurement({ cadenceRpm: 60 })` → `cb` 1 fois ; `startRide` et `startWorkout` jamais appelés ; une seconde mesure → toujours 1.
  - `le désabonnement coupe l'écoute` : désabonner puis mesure → 0 appel.
  - `FirstStride attend une vraie course` (faux minuteurs, `reading` à `{ speedMs: 3, cadenceSpm: 160 }`) : pas d'appel à 4,75 s, un appel à `START_RUN_S` + 0,25 s, plus aucun ensuite ; `reading` à `{ speedMs: 1, cadenceSpm: 100 }` pendant 10 s → aucun.
- [ ] **Step 2 :** `npx vitest run src/app/auto-start.test.ts src/app/first-stride.test.ts` → FAIL.
- [ ] **Step 3 :** écrire `watchFirstStroke` et `FirstStride`.
- [ ] **Step 4 :** même commande → PASS.
- [ ] **Step 5 : commit** `feat(sortie): écouter le premier coup de pédale et la première foulée`.

### Task 4 : `GarageDeparture`, le relais (Opus)

**Files:** Create `src/app/garage-departure.ts` ; Test `src/app/garage-departure.test.ts`

**Interfaces — Produces** (`src/app/garage-departure.ts`) :

```ts
export type Sport = 'bike' | 'run';
export type DeparturePhase = 'idle' | 'asking' | 'walking' | 'waiting' | 'leaving' | 'white';
/** Ce que dit la barre « Rouler » pendant le départ. `going` : « Départ… » sans « Annuler ». */
export type WaitLine =
  | { kind: 'none' }
  | { kind: 'starting' }
  | { kind: 'pedal'; sport: Sport }
  | { kind: 'world' }
  | { kind: 'friend'; name: string }
  | { kind: 'going' }
  | { kind: 'notice'; text: string };

/** Le garage animé, côté départ (GarageStage, tâche 5). */
export interface DepartureStage {
  readonly animated: boolean;
  /** Décroche le vélo (ou rien, en course), va à la porte, l'ouvre, enjambe ; se tient quand il attend, pied à terre. */
  depart(sport: Sport): Promise<void>;
  /** Il part ; se tient quand la caméra passe l'ouverture (moment du blanc). */
  go(): Promise<void>;
  /** Vélo remis sur le trainer d'un coup, porte refermée, retour au mur. */
  cancelDepart(): void;
}

export interface DepartureDeps {
  setTimer(cb: () => void, ms: number): unknown;
  clearTimer(id: unknown): void;
  sport(): Sport;
  hurryWorld(): void;
  calmWorld(): void;
  /** Monde construit, compilé, préchauffé (RideViewLoader.whenPrepared) ; rejette s'il est indisponible. */
  worldReady(): Promise<unknown>;
  watchFirstStroke(sport: Sport, cb: () => void): () => void;
  /** `undefined` ou `animated` faux : chemin sans trajet. */
  stage(): DepartureStage | undefined;
  white: { fadeIn(ms: number): Promise<void>; fadeOut(ms: number): Promise<void> };
  showLine(line: WaitLine): void;
  /** Écran Sortie, puis départ (sortie, course, ou derrière l'ami), caméra posée d'un coup. */
  enterRide(): void;
  /** La première image de la route est à l'écran. */
  firstFrame(): Promise<void>;
  /** « Annuler » pendant la demande à un ami : la demande est retirée. */
  cancelFriend(): void;
}

export const SLOW_WORLD_MS = 8000;
export const WHITE_IN_MS = 300;
export const WHITE_OUT_MS = 700;
export const FIRST_FRAME_MAX_MS = 1500;

export class GarageDeparture {
  constructor(deps: DepartureDeps);
  get phase(): DeparturePhase;
  start(): void;                    // « Rouler » ; ignoré hors de `idle`
  askFriend(name: string): void;    // demande partie ; ignoré hors de `idle`
  friendAccepted(): void;           // l'appelant a déjà fixé le monde de l'ami ; ignoré hors de `asking`
  friendGone(text: string): void;   // refus ou ami parti : comme Annuler, sans cancelFriend, avec `text`
  cancel(notice?: string): void;    // possible en asking / walking / waiting seulement
}
```

Déroulé (chaque rappel asynchrone vérifie un numéro de génération, incrémenté par `cancel`) :
1. `start()` / `friendAccepted()` → `walking` ; `hurryWorld()` ; ligne `starting` ; minuteur `SLOW_WORLD_MS` (ligne `world` si le monde n'est pas prêt) ; `worldReady()` → prêt (rejet → prêt aussi et coup de pédale tenu pour fait : on passe sur l'écran Sortie qui montre l'erreur, comme aujourd'hui). Avec une scène animée : `watchFirstStroke(sport)` et `stage.depart(sport)` → `waiting`. Sans : `waiting` aussitôt, coup de pédale non attendu.
2. En `waiting` : monde pas prêt → ligne `starting` (ou `world` après le minuteur) ; prêt sans coup de pédale → `pedal` ; les deux → `leaving`, ligne `going`, `stage.go()` (sans scène animée ou monde indisponible : rien à attendre).
3. Puis `white` : `fadeIn(WHITE_IN_MS)` → `enterRide()` → première image ou `FIRST_FRAME_MAX_MS` → `fadeOut(WHITE_OUT_MS)` → `idle`, ligne `none`.
4. `cancel(notice?)` : désabonne, efface les minuteurs, `stage.cancelDepart()` (walking / waiting), `cancelFriend()` (asking), `calmWorld()`, `idle`, ligne `notice` ou `none`.

- [ ] **Step 1 : tests** (`vi.useFakeTimers()`, scène et monde factices dont on tient les promesses à la main ; un journal `calls: string[]` de tous les `deps`) :
  - `Rouler presse le monde, marche vers la porte et dit Départ…` : après `start()` → `hurryWorld`, `depart:bike`, ligne `starting`, phase `walking`.
  - `monde prêt puis coup de pédale : il part, blanc, sortie, lumière` : ordre exact `go`, `fadeIn:300`, `enterRide`, `fadeOut:700` ; `enterRide` jamais avant la fin de `fadeIn` ; phase finale `idle`.
  - `coup de pédale avant le monde : il attend le monde` : coup de pédale pendant la marche, `go` absent tant que `worldReady` n'est pas tenue.
  - `monde prêt avant le coup de pédale : Pédale pour partir` : ligne `{ kind: 'pedal', sport: 'bike' }`, pas de `go`.
  - `le monde tarde : Le monde se prépare… au bout de 8 s` : ligne `world` à `SLOW_WORLD_MS`, pas avant.
  - `la première image tarde : la lumière redescend quand même` : `firstFrame` jamais tenue → `fadeOut` à `FIRST_FRAME_MAX_MS`.
  - `course à pied : même déroulé, première foulée` : `sport()` = `run` → `depart:run`, `watchFirstStroke` appelé avec `run`, ligne `pedal` avec `sport: 'run'`.
  - `sans trajet : Départ… jusqu'au monde, puis le fondu, sans attendre de coup de pédale` : `stage()` rend `undefined` (puis `animated: false`) → ni `depart` ni `watchFirstStroke` ; à `worldReady` : `fadeIn`, `enterRide`, `fadeOut`.
  - `monde indisponible : on passe sur l'écran Sortie` : `worldReady` rejette pendant l'attente du coup de pédale → `fadeIn`, `enterRide` sans coup de pédale.
  - `Annuler remet tout en place` : en `waiting` → `cancelDepart`, `calmWorld`, ligne `none`, phase `idle`, désabonnement appelé.
  - `après Annuler, un monde prêt ou un coup de pédale tardif ne lance rien` : `cancel()` puis tenir `worldReady`, `depart` et appeler le coup de pédale → ni `go` ni `enterRide`.
  - `on ne peut plus annuler une fois parti` : `cancel()` en `leaving` et en `white` → sans effet, `enterRide` arrive.
  - `start ignoré hors de idle` : deux `start()` → un seul `depart` ; `askFriend` pendant `walking` → ignoré.
  - `ami : En attente de Léa…, puis départ à l'accord` : `askFriend('Léa')` → ligne `friend`, ni `hurryWorld` ni `depart` ; `friendAccepted()` → `hurryWorld`, `depart`.
  - `ami : Annuler retire la demande, son refus ensuite ne fait rien` : `cancel()` en `asking` → `cancelFriend` ; `friendGone('…')` ensuite → ligne inchangée.
  - `ami parti pendant l'attente : retour au mur, la ligne dit pourquoi` : `friendGone('Léa a quitté la route.')` en `waiting` → `cancelDepart`, ligne `notice`, pas de `cancelFriend`.
  - `cancel avec un message` : `cancel('Home trainer déconnecté.')` → ligne `{ kind: 'notice', text: 'Home trainer déconnecté.' }`.
- [ ] **Step 2 :** `npx vitest run src/app/garage-departure.test.ts` → FAIL.
- [ ] **Step 3 :** écrire `GarageDeparture`.
- [ ] **Step 4 :** même commande → PASS.
- [ ] **Step 5 : commit** `feat(sortie): le relais du garage vers la route`.

### Task 5 : gestes du metteur en scène et `GarageStage` (Sonnet ; Opus commite d'abord les types)

**Files:**
- Modify: `src/domain/garage/layout.ts`, `src/domain/garage/director.ts`, `src/app/garage-stage.ts`
- Test: `src/domain/garage/director.test.ts`, `src/app/garage-stage.test.ts`
- Ne pas toucher : `src/render/`, `src/composition/` (sauf ce que le typage impose, voir Step 0).

**Interfaces — Produces:**
- `layout.ts` : `SpotId` gagne `'exit'` ; `SPOTS.exit = { x: 1.875, z: -1.5, yaw: Math.PI }` (au milieu de la porte, tourné vers dehors).
- `director.ts` :
  - `GarageAct` gagne `'unhook' | 'push' | 'straddle' | 'wait' | 'ride'` ; `GarageEvent` gagne `{ kind: 'ready' }` (il attend, pied à terre) et `{ kind: 'gone' }` (il a passé `OUT_Z`).
  - `type BikePlace = { on: 'trainer' } | { on: 'hand' | 'ridden'; x: number; z: number; yaw: number }`.
  - `GarageFrame` gagne `bike: BikePlace`, `exitDoor: boolean` (la porte doit être levée pour le départ), `chase: number` (0 → 1 : part de la caméra déjà passée sur la pose de poursuite), `waitS: number` (temps passé à attendre, pour les gestes de vie de la vue).
  - Constantes exportées : `UNHOOK_S = 0.4`, `STRADDLE_S = 0.6`, `RIDE_ACCEL = 1.2` (m/s²), `TROT_SPEED = 1.8` (m/s, course à pied), `BIKE_SIDE_M = 0.32`, `OUT_Z = -3.4`, `CHASE_S = 1.2`.
  - `depart(sport: 'bike' | 'run'): void` — vélo : au vélo, décroche (`unhook`, `UNHOOK_S`, le vélo passe `hand`), pousse jusqu'à `exit` (`push`, vélo à sa droite à `BIKE_SIDE_M`, droite = `(-cos yaw, sin yaw)`), enjambe (`straddle`, vélo `ridden`), puis `wait` (événement `ready`, `busy` faux). Course : trottine à `TROT_SPEED` jusqu'à `exit`, attend debout. `exitDoor` vrai dès le départ. Laisse tomber visites et écriture en attente (comme `mount`).
  - `go(): void` — seulement en `wait` (sinon ignoré) : `ride`, avance tout droit selon son cap en accélérant de `RIDE_ACCEL` (course : jusqu'à 3 m/s), `chase` monte de 0 à 1 en `smoothstep` sur les `CHASE_S` premières secondes, événement `gone` quand `z <= OUT_Z`, puis il ne bouge plus.
  - `cancelDepart(): void` — vélo `trainer` dès l'image suivante, `exitDoor` faux, il retourne au mur (`goTo('back')`).
  - `get waiting(): boolean`.
- `garage-stage.ts` : `get animated(): boolean` (scène branchée, accueil actif, pas `still`) ; `depart(sport): Promise<void>` (tenue à `ready`, aussitôt si pas `animated`) ; `go(): Promise<void>` (tenue à `gone`) ; `cancelDepart(): void`. `sleep()` tient les promesses en cours, comme il le fait pour `mount`. `GarageStage` satisfait `DepartureStage` (tâche 4). `mount()` reste jusqu'à la tâche 8.

- [ ] **Step 0 (Opus, avant la délégation) :** ajouter les types, les constantes et les signatures ci-dessus (corps `throw new Error('à faire')`), `npm run typecheck` sans erreur, commit `chore(garage): interfaces du départ`.
- [ ] **Step 1 : tests du metteur en scène** (avec l'aide `run` du fichier) :
  - `départ à vélo : décroche, pousse jusqu'à la porte, enjambe, attend` : événements `[{ kind: 'ready' }]` ; des images `push` avec `bike.on === 'hand'` et `speed > 0` ; dernière image `{ x: SPOTS.exit.x, z: SPOTS.exit.z, yaw: Math.PI, act: 'wait', busy: false, exitDoor: true, bike: { on: 'ridden' } }` ; le trajet dure moins de 4 s.
  - `en attendant, il ne bouge pas` : 10 s de plus → `speed === 0`, `x`, `z` inchangés, `waitS` ≈ 10.
  - `pendant la poussée, le vélo ne traverse ni le trainer ni le bureau` : chaque `bike` `hand` hors de `DESK` et de la boîte du trainer (`OBJECTS.bike` à `y = 0`).
  - `il part : la caméra passe sur la poursuite, il sort` : `go()` → `chase` croissant de 0 à 1, `z` décroissant, événement `gone` une fois, `x` constant.
  - `go avant d'attendre est ignoré` : `go()` pendant la poussée → aucun `ride` ; il finit en `wait`.
  - `Annuler : le vélo revient d'un coup, il retourne au mur` : `cancelDepart()` en `push` → image suivante `bike: { on: 'trainer' }`, `exitDoor: false` ; à la fin au mur, `busy: false`.
  - `course à pied : il trottine jusqu'à la porte, sans vélo` : `depart('run')` → vitesse max ≈ `TROT_SPEED`, `bike.on === 'trainer'` partout, `ready`.
- [ ] **Step 2 : tests de `GarageStage`** :
  - `depart se tient quand il attend, go quand il est sorti`.
  - `sans animation, depart et go se tiennent aussitôt` (mouvements réduits).
  - `sleep tient les promesses du départ` : `go()` puis `setActive(false)` → tenue.
- [ ] **Step 3 :** `npx vitest run src/domain/garage src/app/garage-stage.test.ts` → FAIL.
- [ ] **Step 4 :** écrire les gestes et les méthodes du stage.
- [ ] **Step 5 :** même commande → PASS (les anciens tests aussi).
- [ ] **Step 6 : commit** `feat(garage): décrocher, pousser, enjamber, attendre, partir`.

### Task 6 : la scène du garage

**Files:**
- Modify: `src/render/garage/garage-camera.ts` (6a), `src/render/garage/garage-view.ts`, `src/render/garage/garage-rider.ts`, `src/render/garage/garage-outside.ts`, `src/render/garage/garage-room.ts` (6b selon besoin)
- Test: `src/render/garage/garage-camera.test.ts`

**Interfaces:**
- Consumes : `GarageFrame.bike / exitDoor / chase / waitS / act` (tâche 5), `ChaseStart` (tâche 1).
- Produces :
  - `garage-camera.ts` : `chaseFrame(rider: { x: number; z: number; yaw: number }, pose: ChaseStart): CameraFrame` — `f = (sin yaw, cos yaw)` ; position `rider − f·backM`, hauteur `upM` ; cible = position + `(f.x·cos p, sin p, f.z·cos p)·(backM + LOOK_AHEAD_M)` ; `fov = pose.fovDeg`. `blendFrames(a: CameraFrame, b: CameraFrame, k: number): CameraFrame` (interpolation linéaire de tout, `k` borné à [0, 1]).
  - `GarageView.setChase(pose: ChaseStart | undefined): void` ; `show()` place la caméra sur `blendFrames(garageCamera(aspect), chaseFrame(f, pose), f.chase)` quand une pose est donnée.

**6a — caméra (Opus)**
- [ ] **Step 1 : tests** :
  - `à la fin du départ, la caméra du garage est celle de la poursuite` : `chaseFrame({ x: 1.875, z: -3.4, yaw: Math.PI }, chaseStart(0, 0))` → position `(1.875, 1.85, 1.0)` à 1e-6, `fov` 58, cible en `z < −3.4`.
  - `blendFrames : 0 rend le garage, 1 la poursuite, borné au-delà`.
- [ ] **Step 2 :** `npx vitest run src/render/garage/garage-camera.test.ts` → FAIL ; **Step 3 :** écrire ; **Step 4 :** PASS.
- [ ] **Step 5 :** brancher `setChase` et le mélange dans `GarageView.show` (la projection des boutons `rects()` reste sur la caméra du garage tant que `chase === 0`). Commit `feat(garage): la caméra rejoint la poursuite`.

**6b — vélo détaché, porte, ciel, poses (Sonnet, après 6a)**
- [ ] **Step 6 :** le vélo suit `f.bike` : sur le trainer comme aujourd'hui ; `hand` / `ridden` : un clone du même `bike.glb` **avec sa roue arrière visible**, posé au sol à `(x, z, yaw)` ; le trainer reste à sa place, vide (le vélo du trainer masqué). `exitDoor` lève la porte comme `setDoor(true)`, sans toucher aux amis ; `settling` reste vrai tant qu'elle bouge.
- [ ] **Step 7 :** dehors surexposé par la porte : le ciel vu par l'ouverture tend vers le blanc chaud du calque (`#fff6e8`), pour que le calque prolonge une lumière déjà là.
- [ ] **Step 8 :** poses de `GarageRider` : décrocher (`unhook`, bras vers la selle et le guidon), pousser (`push`, main gauche au guidon), enjamber puis attendre pied à terre (`straddle` / `wait` : assis, pied gauche au sol, pied droit sur la pédale), gestes de vie espacés en `wait` d'après `waitS` (regarder dehors, ajuster le casque) **sans pédaler**, rouler (`ride` : pédalage, cadence liée à `speed`). Course à pied : trotter (allure de course existante de `run-pose.ts`), attendre debout. `idleWakeMs` réveille la scène pour les gestes de vie.
- [ ] **Step 9 :** `npm run typecheck` et `npx vitest run src/render/garage` → PASS. Vérification visuelle impossible en CI : décrire ce qui reste à voir sur l'appareil dans le compte rendu. Commit `feat(garage): vélo détaché, porte et lumière du dehors`.

### Task 7 : calque blanc et ligne d'attente (Sonnet ; Opus commite d'abord les signatures)

**Files:**
- Create: `src/ui/home/departure-view.ts` ; Test `src/ui/home/departure-view.test.ts`
- Modify: `index.html` (calque au niveau de l'application, hors des écrans ; ligne et « Annuler » dans `.home-trip`), `src/ui/home/home.css`

**Interfaces — Produces:**
- `waitLineText(line: WaitLine): string | undefined` : `starting` → `undefined` ; `pedal` bike → « Pédale pour partir », run → « Cours pour partir » ; `world` → « Le monde se prépare… » ; `friend` → « En attente de {name}… » ; `notice` → son texte ; `going`, `none` → `undefined`.
- `DepartureWhiteView` sur `#departure-white` (`position: fixed; inset: 0; pointer-events: none; background: #fff6e8; opacity: 0`, au-dessus des deux canevas et des écrans) : `fadeIn(ms): Promise<void>` jusqu'à `WHITE_PEAK = 0.96`, `fadeOut(ms): Promise<void>` jusqu'à 0 ; courbe : montée `ease-in`, descente `ease-out` (les yeux qui s'habituent). Se tient à la fin de la transition (`transitionend`, ou un minuteur de `ms + 50` s'il ne vient pas). En `prefers-reduced-motion`, durées divisées par 2.
- `DepartureBarView` : `constructor(cancel: () => void)`, `show(line: WaitLine): void` — hors `none` : bouton `#home-ride` désactivé, libellé « Départ… » ; `#departure-line` affiche `waitLineText` ; `#departure-cancel` (« Annuler ») visible en `starting`, `pedal`, `world`, `friend`, caché en `going`, `notice`, `none`. `none` et `notice` rendent « Rouler » / « Courir » (selon `HomeView.setSport`) et le bouton actif ; `notice` s'efface au bout de 5 s.

- [ ] **Step 0 (Opus) :** fichier avec les signatures et `index.html` avec les trois éléments, commit `chore(accueil): interfaces de la barre de départ`.
- [ ] **Step 1 : tests** (environnement `happy-dom` comme les autres tests de `src/ui/home`) : chaque `WaitLine` → texte attendu ; `show(pedal)` → libellé « Départ… », `disabled`, « Annuler » visible ; `show(going)` → « Annuler » caché ; `show(none)` → « Rouler », actif ; clic « Annuler » → `cancel` appelé.
- [ ] **Step 2 :** `npx vitest run src/ui/home/departure-view.test.ts` → FAIL ; **Step 3 :** écrire vues et CSS (marges `env(safe-area-inset-*)`, ligne posée au-dessus de « Rouler », pas de carte flottante ; même rendu en ancien menu) ; **Step 4 :** PASS.
- [ ] **Step 5 : commit** `feat(accueil): calque blanc et ligne d'attente du départ`.

### Task 8 : branchement (Opus)

**Files:**
- Create: `src/composition/departure.ts`
- Modify: `src/composition/index.ts` (après `composeOnline`, avant `composeGarage`), `src/composition/wiring.ts`, `src/composition/screens.ts`, `src/composition/garage-kit.ts`, `src/composition/group.ts`, `src/infra/net/world-client.ts` ; Tests `src/infra/net/world-client.test.ts`, `src/app/garage-stage.test.ts`, `src/domain/garage/director.test.ts`

**Interfaces:**
- `Wiring` : `departure: GarageDeparture` ; `departureStage?: DepartureStage & { setChase(pose: ChaseStart | undefined): void }` (posé par `garage-kit.ts`, retiré au `detach`) ; `beforeRide` disparaît.
- `WorldClient.positionOf(slot: number): NetPosition | undefined` : la dernière `state.pos` reçue de ce coureur (gardée dans `Remote`), `undefined` s'il est oublié.

- [ ] **Step 1 : test `positionOf`** : après un instantané décodé pour le slot 7 → sa position ; slot inconnu → `undefined`. FAIL, écrire, PASS.
- [ ] **Step 2 : `composeDeparture(w)`** crée `GarageDeparture` avec : `hurryWorld`/`calmWorld` → `w.rideViews` ; `worldReady` → `w.rideViews.whenPrepared()` ; `watchFirstStroke('bike')` → `w.autoStart.watchFirstStroke`, `('run')` → `FirstStride` chargé avec `w.runSensors()` (import dynamique) ; `stage` → `w.departureStage` ; `go` de cet adaptateur fait d'abord `setChase(w.rideViews.view?.departurePose())` ; `white`/`showLine` → les vues de la tâche 7 ; `enterRide` → `w.router.go('sortie')`, puis `w.startRideBehind(w.world.positionOf(slot) ?? posAccord)` si un ami est rejoint, sinon `w.startRide()`, puis `w.rideViews.view?.snapCamera()` ; `firstFrame` → `w.rideViews.view?.firstFrame ?? jamais` ; `cancelFriend` → `w.follow.stop('manual')`. Trainer déconnecté (`w.devices` `changed`) en `walking`/`waiting` à vélo → `cancel('Home trainer déconnecté.')`. En développement, `globalThis.__moulinetteDeparture = departure`.
- [ ] **Step 3 : `screens.ts`** : `startRide` de `HomeView` → `w.departure.start()` (le garde `starting` et `beforeRide` disparaissent). `resumeRide` inchangé.
- [ ] **Step 4 : `garage-kit.ts`** : `w.departureStage` = adaptateur de `stage` + `view.setChase` posé à `attach`, retiré à `detach` ; `sync()` appelle `w.departure.cancel()` quand l'accueil n'est plus actif ; `MOUNT_MAX_MS` et `w.beforeRide` supprimés ; `GarageStage.mount`, `GarageDirector.mount`, l'événement `mounted` et leurs tests supprimés.
- [ ] **Step 5 : rejoindre un ami depuis la porte** : `DoorOnline.join` (`online.ts`) → `w.departure.askFriend(name)` puis `w.follow.request(slot, name, 'place')`. Dans `group.ts`, `follow.on('started')` en mode `place` **quand `w.departure.phase === 'asking'`** : `w.journey.setCourse(w.home.selectedCourseId())`, `w.journey.placeAt(pos)`, `w.syncViewWorld()`, retenir `slot` et `pos`, `w.departure.friendAccepted()` ; sinon, le chemin d'aujourd'hui. `follow.on('ended')` → `w.departure.friendGone(followEndText(reason, name))` (sans effet hors attente).
- [ ] **Step 6 :** `npm run lint`, `npm run typecheck`, `npm test`, `npm run budget` → tout passe, budget sous 165 Kio. Commit `feat(sortie): Rouler sort du garage jusqu'à la route`.

### Task 9 : e2e cinq profils, nouveauté, doc (Sonnet)

**Files:**
- Modify: `tools/e2e/scenarios/garage.cjs` (étape « rouler » et partie ancien menu), `docs/design/accueil-garage.md` (ligne « Rouler » du tableau des gestes)
- Create: `src/domain/whatsnew/catalog/AAAA-MM-JJ-garage-vers-route.ts` (date du jour de l'implémentation)
- Ne pas toucher : `tools/e2e/scenarios/autostart.cjs` (il doit passer tel quel).

- [ ] **Step 1 : scénario `garage.cjs`**, à la place de l'étape « rouler » :
  - **Annuler** : dans un seul `page.evaluate`, cliquer `#home-ride` puis `#departure-cancel` (le relais n'a pas pu partir entre les deux) → `#home-ride` libellé « Rouler » et actif, `location.hash === '#accueil'` encore 1,5 s après (le trainer simulé pédale en continu : rien ne doit partir).
  - **Départ** : clic `#home-ride` → libellé « Départ… » ; puis `#sortie`, `#ride-toggle` = « Arrêter la sortie » ; `#ride-loading` caché quand l'opacité de `#departure-white` revient à 0 ; `__moulinetteDeparture.phase === 'idle'` ; garage libéré (étape existante).
  - **Ancien menu** : même départ depuis `#home-ride` → sortie lancée.
  - En CI le garage est dégradé : c'est le chemin sans trajet qui est vérifié ; l'écrire en commentaire en tête du scénario.
- [ ] **Step 2 :** `npm run e2e -- garage --profile all` et `npm run e2e -- autostart --profile all` en local seulement si l'environnement le permet ; sinon la CI les joue sur la PR (le dire).
- [ ] **Step 3 : nouveauté** (copier `2026-12-05-garage-plus-vif.ts`) : `kind: 'improved'`, `title: 'Du garage à la route'`, `text: 'Tu sors de ton garage à vélo, droit sur la route : ta sortie part à ton premier coup de pédale, sans écran de chargement.'`, une icône existante du catalogue. `npx vitest run src/domain/whatsnew --experimental.fsModuleCache=false` → PASS.
- [ ] **Step 4 : doc** : ligne « Rouler » de `accueil-garage.md` → « décroche le vélo, le pousse jusqu'à la porte et attend pied à terre ; au premier coup de pédale, monde prêt, il sort et la route prend le relais dans la lumière | ≈ 2 s, puis l'attente » ; une ligne au journal des décisions du 2026-12-08 renvoyant à la spec.
- [ ] **Step 5 : commit** `test(e2e): départ depuis le garage, annulation ; nouveauté`.

### Fin (Opus)

- [ ] Relire tout le diff de la branche contre la spec ; `npm run lint`, `npm run typecheck`, `npm test`, `npm run budget`.
- [ ] Pousser par SSH, ouvrir la PR vers `main` : ce qui est vérifié en CI (chemin sans trajet, cinq profils), ce qui reste à voir sur l'appareil (trajet, raccord de caméra, pas de saccade ni d'image figée dans le blanc), « entrée de nouveauté ajoutée : Du garage à la route ».
