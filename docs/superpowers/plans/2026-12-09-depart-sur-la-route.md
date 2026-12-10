# Attendre le départ sur la route : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** « Rouler » fait sortir le cycliste du garage jusqu'au point de départ, où il attend, pied à terre, le premier coup de pédale ou la première foulée.

**Architecture:** Le metteur en scène du garage freine et pose le pied à la place du passage (déjà le point 0 du trajet). L'avatar de la route reprend cette pose. Le relais `GarageDeparture` gagne une phase `road` : écran Sortie affiché, il attend le coup de pédale et démarre la sortie.

**Tech Stack:** TypeScript, three.js, Vitest, Playwright (`tools/e2e`).

**Spec:** `docs/superpowers/specs/2026-12-09-depart-sur-la-route-design.md`

## Global Constraints

- Worktree `C:\Users\Tom\projects\zwift-2-depart`, branche `depart-sur-la-route`. Ne jamais faire `git switch` dans `C:\Users\Tom\projects\zwift-2`.
- Couches `shared < domain < infra < app < ui, render` ; rien dans `main.ts` ; budget de lancement 165 Kio, le code du départ reste chargé à part.
- Texte exact : « Pédale pour partir » (vélo), « Cours pour partir » (course).
- Tests unitaires depuis PowerShell : `npx vitest run <chemin>` ; pour le catalogue, ajouter `--experimental.fsModuleCache=false`. Pas d'e2e en local : la CI les joue sur les cinq profils.
- À la fin : PR vers `main`, poussée par SSH.

## Review Focus

- Le cycliste pédale déjà en arrivant : la sortie part à la première mesure reçue, une seule fois (tâche 3).
- Une séance chargée, puis « Rouler » : au coup de pédale la sortie démarre, pas la séance (tâche 4).
- Retour à l'accueil pendant l'attente sur la route, puis pédalage : rien ne démarre, et « Rouler » refonctionne (tâches 3 et 4).
- Second départ après une sortie arrêtée : il attend au départ du parcours, chrono et distance à zéro, pas là où la sortie d'avant s'est finie (tâche 4).
- Trainer perdu pendant l'attente sur la route : l'attente continue, le coup de pédale d'après la reconnexion lance la sortie (tâche 3).

---

### Task 1 : Il freine, s'arrête au passage et pose le pied

**Files:**
- Modify: `src/domain/garage/director.ts`, `src/domain/garage/door-portal.ts`
- Test: `src/domain/garage/director.test.ts`, `src/domain/garage/door-portal.test.ts`

**Interfaces:**
- Produces: `GarageFrame.grounded: number` (0 à 1) ; `DepartureFrame.rider.grounded: number` ; `export const RIDE_BRAKE = 1.6` (m/s²), `export const PLANT_S = 0.5` (s). L'événement `gone` n'arrive qu'une fois arrêté et le pied posé.

- [ ] **Step 1 : tests qui échouent.** Dans `director.test.ts`, à partir du test « il part : la caméra passe sur la poursuite, il sort » (même montage, `go()` puis pas de 1/60 s en gardant les images), pour `bike` et `run` :

```ts
// « il freine et s'arrête pile à la place du passage, puis pose le pied avant gone »
expect(frames.every((f) => f.z >= passagePose().z - 1e-9)).toBe(true);
const stopped = frames.findIndex((f) => f.z === passagePose().z);
const goneAt = frames.findIndex((f) => f.events.some((e) => e.kind === 'gone'));
expect(frames[stopped]!.speed).toBeLessThanOrEqual(0.3);
expect(goneAt - stopped).toBeGreaterThanOrEqual(Math.floor(PLANT_S * 60) - 1);
expect(frames[goneAt]!).toMatchObject({ speed: 0, grounded: 1, act: 'ride', chase: 1 });
expect(frames[0]!.grounded).toBe(0);
```

Ajouter aussi : après `gone`, puis `backHome()`, `update(0.1).grounded === 0`. Dans `door-portal.test.ts` : une image `{ ...frame(-6.5), grounded: 0.5 }` donne `ride.rider.grounded === 0.5`.

- [ ] **Step 2 :** `npx vitest run src/domain/garage` → FAIL.
- [ ] **Step 3 : implémenter.** Dans l'étape `ride`, la vitesse est le minimum de l'allure maximale, de `v + RIDE_ACCEL·dt` et de `sqrt(0,25² + 2·RIDE_BRAKE·reste)` ; `z` s'arrête exactement à `PASSAGE_Z`. Puis une étape `plant` (`PLANT_S`), `grounded = t / PLANT_S`, `act()` y rend `ride`, `chase` continue de monter ; `gone` à la fin. `grounded` revient à 0 dans `resetOutside`.
- [ ] **Step 4 :** `npx vitest run src/domain/garage src/render/garage` → PASS.
- [ ] **Step 5 :** commit « Garage : il s'arrête au départ et pose le pied ».

### Task 2 : L'avatar de la route sait poser le pied à terre

**Files:**
- Modify: `src/render/riders/garage-pose.ts`, `src/render/riders/rider.ts`, `src/render/ride-view.ts`
- Test: `src/render/riders/garage-pose.test.ts`, `src/render/riders/rider.test.ts` (à créer ; assets factices comme dans `runner.test.ts` ou `garage-rider.test.ts`)

**Interfaces:**
- Consumes: `DepartureFrame.rider.grounded` (tâche 1), `solveStraddlePose(fit)`, `STRADDLE_CRANK`.
- Produces: `groundedCrank(crank: number, grounded: number): number` ; `Rider.animate(dtS, cadenceRpm, speedMs, standing = false, grounded = 0)` ; `Rider.crankAngle: number` (lecture) ; `RideView.setGrounded(on: boolean): void`.

- [ ] **Step 1 : tests qui échouent.**

```ts
// garage-pose.test.ts
expect(groundedCrank(1, 0)).toBe(1);
expect(groundedCrank(1, 1)).toBeCloseTo(STRADDLE_CRANK, 9);
// mi-chemin par le plus court : à ±π près, jamais le grand tour
expect(groundedCrank(STRADDLE_CRANK + 0.4, 0.5)).toBeCloseTo(STRADDLE_CRANK + 0.2, 9);

// rider.test.ts : pied à terre, il ne pédale pas et prend la pose du garage ; relevé, il repédale
rider.animate(0.5, 90, 0, false, 1);
expect(rider.crankAngle).toBeCloseTo(STRADDLE_CRANK, 9);
// os et bassin égaux à poseTable([solveStraddlePose(readBikeFit(assets.bike))])
rider.animate(0.5, 90, 3, false, 0);
expect(rider.crankAngle).not.toBeCloseTo(STRADDLE_CRANK, 3);
```

- [ ] **Step 2 :** `npx vitest run src/render/riders` → FAIL.
- [ ] **Step 3 : implémenter.** `Rider` mêle os et bassin vers la table `straddle` à hauteur de `grounded`, comme la danseuse vers `standTable` ; avec `grounded > 0` la cadence est ignorée et la manivelle vaut `groundedCrank`. `RideView` : `drawDeparture` passe `r.grounded` à `rider.animate` ; la boucle normale garde une valeur qui rejoint la cible de `setGrounded` en 0,5 s (0 pour une vue qui n'a rien reçu) ; `endDeparture` et `snapCamera` la posent d'un coup sur la cible.
- [ ] **Step 4 :** `npx vitest run src/render` → PASS.
- [ ] **Step 5 :** commit « Sortie : le cycliste sait poser le pied à terre ».

### Task 3 : Le relais attend sur la route

**Files:**
- Modify: `src/app/garage-departure.ts`, `src/ui/home/departure-view.ts`
- Test: `src/app/garage-departure.test.ts`, test de `departure-view` (celui qui couvre `waitLineText`)

**Interfaces:**
- Produces:
  - `DeparturePhase` gagne `'road'`.
  - `WaitLine` perd `{ kind: 'pedal' }`.
  - `DepartureDeps` perd `enterRide()` et gagne `showRoad(): void` (écran Sortie, avatar pied à terre), `startRide(): void`, `showStartPrompt(sport: Sport | undefined): void`. `watchFirstStroke` est inchangé, appelé seulement à l'arrivée sur la route.
  - `GarageDeparture.roadOver(): void` (la sortie ou la course a démarré autrement) et `leftRoad(): void` (écran Sortie quitté ; retire aussi l'ami par `cancelFriend`). Sans effet hors phase `road`.

- [ ] **Step 1 : tests qui échouent.** Adapter `setup()` (`showRoad`, `startRide`, `showStartPrompt` consignés dans `calls`). Remplacer les tests qui demandent un coup de pédale avant de partir, et ajouter :

```ts
it('monde prêt : il sort sans attendre de coup de pédale, puis attend sur la route', async () => {
  // toWaiting, world.resolve, settle, gone().resolve, settle
  expect(t.calls.slice(t.calls.indexOf('go'))).toEqual(['go', 'fadeIn:300', 'showRoad', 'fadeOut:700', 'prompt:bike', 'watch:bike']);
  expect(t.departure.phase).toBe('road');
  expect(t.line()).toEqual({ kind: 'none' });
});
it('le coup de pédale sur la route lance la sortie, une fois', async () => {
  // jusqu'à road, puis stroke(); stroke()
  expect(t.calls.filter((c) => c === 'startRide')).toHaveLength(1);
  expect(t.calls.slice(-3)).toEqual(['unwatch', 'prompt:none', 'startRide']);
  expect(t.departure.phase).toBe('idle');
});
```

Autres cas, chacun un test : par la porte (`portal: true`) la suite est `['go', 'showRoad', 'prompt:bike', 'watch:bike']` ; `roadOver()` retire l'attente sans `startRide` ; `leftRoad()` aussi, puis `start()` repart ; `leftRoad()` après `askFriend` + `friendAccepted` appelle `cancelFriend` ; `cancel('Home trainer déconnecté.')` et `friendGone(...)` en phase `road` ne changent rien ; sans trajet (`none`, `still`) : `fadeIn`, `showRoad`, `fadeOut`, puis attente ; monde indisponible : `showRoad` puis `startRide` aussitôt, sans `watch` ; `showRoad` qui lève : phase `idle`, blanc redescendu, pas d'attente.

- [ ] **Step 2 :** `npx vitest run src/app/garage-departure.test.ts` → FAIL.
- [ ] **Step 3 : implémenter.** `check()` part dès que `ready` (ou monde indisponible) ; `stroked` disparaît. Après le passage (porte ou blanc, après le `fadeOut`), le relais passe en `road`, montre la phrase et arme `watchFirstStroke`. Au coup de pédale : désarmer, phase `idle`, puis `startRide()`. `ui/home/departure-view.ts` : retirer le cas `pedal`.
- [ ] **Step 4 :** `npx vitest run src/app src/ui/home` → PASS.
- [ ] **Step 5 :** commit « Départ : le relais attend le coup de pédale sur la route ».

### Task 4 : La phrase sur l'écran Sortie et le branchement

**Files:**
- Create: `src/ui/ride/start-prompt-view.ts`, `src/ui/ride/start-prompt-view.test.ts`
- Modify: `index.html` (dans `.ride`, après `#hud`), `src/ui/ride/sortie.css`, `src/composition/departure-kit.ts`, `departure.ts`, `screens.ts`, `ride.ts`, `run.ts`, `workout.ts`

**Interfaces:**
- Consumes: tâches 2 et 3.
- Produces: `class StartPromptView { constructor(el?: HTMLElement); show(sport: 'bike' | 'run' | undefined): void }`, élément `<p id="ride-start-prompt" class="ride-start-prompt" role="status" hidden>` ; `Departure` expose aussi `roadOver?` et `leftRoad?`.

- [ ] **Step 1 : test de la vue** (élément factice, comme `ride-underlay-view.test.ts`) : `show('bike')` → texte « Pédale pour partir », `hidden === false` ; `show('run')` → « Cours pour partir » ; `show(undefined)` → `hidden === true`.
- [ ] **Step 2 :** `npx vitest run src/ui/ride/start-prompt-view.test.ts` → FAIL, puis écrire la vue → PASS. Style : pastille centrée en bas, au-dessus des commandes, avec `env(safe-area-inset-*)`, sans gêner les touches (`pointer-events: none`).
- [ ] **Step 3 : brancher** dans `departure-kit.ts` :
  - `hurryWorld` : sans ami, `journey.setCourse(home.selectedCourseId())` et `syncViewWorld()` avant de presser (ancrage au départ du parcours, pas à la fin de la sortie d'avant).
  - `showRoad` : par la porte, `door.pass()`, `setGrounded(true)`, `endDeparture()` ; sinon `router.go('sortie')`, relire la position de l'ami (`world.positionOf`) et `journey.placeAt`, `setGrounded(true)`, `snapCamera()`.
  - `startRide` : `setGrounded(false)`, puis `startRideBehind(friend.pos)` ou `startRide()` ; rien si `rideSession.active || runActive()`.
  - `showStartPrompt` : `StartPromptView`. `roadOver` et `leftRoad` passent aussi `setGrounded(false)` et cachent la phrase (par `showStartPrompt(undefined)` appelé par le relais).
  - `rideViews.on('ready', (v) => v.setGrounded(departure.phase === 'road'))` (vue refaite après perte du GPU).
- [ ] **Step 4 : les autres modules.**
  - `workout.ts` : `rideScreenOpen: () => w.router.current() === 'sortie' && w.departure.phase !== 'road'` (le routeur arme le départ automatique après coup, par `hashchange` : le désarmer ne suffirait pas).
  - `screens.ts` : quand `v !== 'sortie'`, `w.departure.leftRoad?.()`.
  - `ride.ts` (`rideSession.on('started')`) et `run.ts` (`s.on('started')`) : `w.departure.roadOver?.()`.
  - Vérifier les autres lectures de `departure.phase` (`Grep`) : aucune ne doit prendre `road` pour un départ annulable.
- [ ] **Step 5 :** `npm run typecheck && npm run lint && npx vitest run` → tout passe ; `npm run build && npm run budget` → sous 165 Kio.
- [ ] **Step 6 :** commit « Départ : on attend sur l'écran Sortie, avec Pédale pour partir ».

### Task 5 : Scénarios, nouveauté, doc, PR

**Files:**
- Modify: `tools/e2e/scenarios/run.cjs`, `tools/e2e/scenarios/garage.cjs`, `docs/design/accueil-garage.md`
- Create: `src/domain/whatsnew/catalog/2026-12-09-attente-au-depart.ts`
- Vérifier : `tools/e2e/scenarios/boot.cjs` (touche aussi `home-ride`)

- [ ] **Step 1 : `run.cjs`, étape « marche avant la course ».** Après `click('home-ride')` (garage sans trajet) : attendre `#sortie` et `#ride-start-prompt` visible « Cours pour partir » ; à 4 km/h pendant 10 s, `ride-toggle` reste « Démarrer la course » et le récap fermé. `setBelt(10)` : la course démarre **sans clic** (retirer le `click('ride-toggle')`), la phrase se cache. Garder la branche garage animé : Annuler n'y est plus offert une fois sorti.
- [ ] **Step 2 : `garage.cjs`.** Après « rouler » : `#ride-start-prompt` caché, chrono lancé (le trainer simulé pédale). Au second « Rouler » (ancien menu), choisir d'abord la séance `sample:sweet-spot` comme dans `autostart.cjs` : la sortie démarre, `wo-start` reste visible (séance non lancée), et la distance repart de près de 0.
- [ ] **Step 3 : nouveauté.** `kind: 'improved'`, `icon: 'home'`, `title: 'Ta sortie t’attend sur la route'`, `text: 'Après « Rouler », tu sors de ton garage jusqu’au départ : ta sortie commence là, à ton premier coup de pédale.'`. `npx vitest run src/domain/whatsnew --experimental.fsModuleCache=false` → PASS.
- [ ] **Step 4 : doc.** Dans `accueil-garage.md`, la ligne « Rouler » du tableau des gestes dit où il attend.
- [ ] **Step 5 :** commit, `git fetch && git merge origin/main`, relancer les vérifications de la tâche 4, pousser par SSH, ouvrir la PR vers `main`. Dire dans la PR : la CI joue le chemin sans trajet ; la sortie animée, l'arrêt, le pied à terre et le raccord au passage restent à vérifier sur appareil (desktop, mac, pixel9, iphone13, ipad). Puis suivre la CI.
