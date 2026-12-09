# La porte du garage donne sur le vrai monde — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** au départ du garage, la porte se lève sur la vraie route dessinée en direct sous le garage ; l'avatar de la route prend le relais au seuil, la caméra passe la porte, la sortie démarre, sans blanc ni coupure.

**Architecture :** deux canevas superposés pendant le départ : `#view` (la route) dessous, `#garage-canvas` (transparent dans l'ouverture) dessus. Une transformation rigide pure relie le garage au monde (ancrée sur la place du personnage au passage = point 0 du trajet). À chaque image du garage, `GarageStage.afterFrame` fait dessiner une image de la route avec la caméra et l'avatar du garage ramenés dans le monde (`RideView.drawDeparture`), dans la même image. `GarageDeparture` (app) orchestre : porte fermée jusqu'à « monde prêt » + sonde de cadence, porte levée, coup de pédale, relais au seuil, passage.

**Tech Stack :** TypeScript, three.js (`three/webgpu`, WebGPU ou WebGL2), Vitest, Playwright (`tools/e2e`).

**Spec :** [docs/superpowers/specs/2026-12-08-porte-sur-le-monde-design.md](../specs/2026-12-08-porte-sur-le-monde-design.md) (et, pour tout ce qu'elle ne change pas, [2026-12-08-garage-vers-sortie-design.md](../specs/2026-12-08-garage-vers-sortie-design.md)).

**Où :** worktree `C:\Users\Tom\projects\zwift-2-depart`, branche `garage-vers-sortie` (PR #151). Jamais de `git switch` dans `C:\Users\Tom\projects\zwift-2`.

## Global Constraints

- Couches `shared < domain < infra < app < ui, render` (ESLint) ; rien dans `src/main.ts` ; une classe, une responsabilité, un test à côté ; horloge injectée.
- Tests unitaires depuis PowerShell : `npx vitest run <chemin>`.
- Budget de lancement 165 Kio : tout le code du départ reste dans les modules chargés à part (`composition/departure-kit.ts`, `garage-kit.ts`, la scène du garage, la vue de la route).
- Mémoire : rien de neuf ; le garage est libéré juste après le passage (`GarageScene.release`, comme aujourd'hui).
- Anti-objectifs : aucun flash blanc, fondu entre décors, saut de cadrage, image figée, ni changement de pose ou de place du personnage sur le chemin « porte ouverte ».
- Repli inchangé (PR #151) : mouvements réduits, rendu logiciel (CI), ancien menu → chemin sans trajet ; appareil trop lent à la sonde → départ animé de la PR #151 (décor générique, blanc).
- L'accueil au repos ne change pas : décor générique, amis sur leur trainer, le monde ne dessine pas.
- iPhone bord à bord : les deux canevas couvrent tout l'écran, encoche comprise.
- Textes en français. Pas de nouvelle entrée de nouveauté ; revoir `src/domain/whatsnew/catalog/2026-12-08-garage-vers-route.ts`.
- Fin : `npm run lint`, `npx tsc --noEmit`, budget, push SSH sur `garage-vers-sortie` ; la CI joue les e2e sur les cinq profils ; dire dans la PR ce qui se vérifie sur l'appareil.

## Review Focus

1. **Monde dont le point de départ a du relief ou des murs juste derrière** (Alpe dans le village, Vélodrome en salle, Montréal derrière la grille) : la caméra, ramenée jusqu'à ~12 m derrière le point 0, ne doit pas se trouver dans un mur ou sous le sol vu par la porte. Attendu : la vue par la porte reste propre sur chaque monde ; sinon on recule moins (tâche 2, test `cameraStaysAboveRoad`).
2. **Taille des deux canevas différente** (accueil et Sortie n'ont pas la même boîte sur un profil) : le passage sauterait. Attendu : même rectangle à l'écran pendant le départ et au passage, sur les cinq profils (tâche 7, contrôle e2e).
3. **Place de l'avatar sur la route décalée par le trafic** (couloir non nul au point 0) : l'avatar apparaîtrait à côté du personnage. Attendu : l'ancrage prend la place réelle de l'avatar, couloir compris (tâche 3, test `departureAnchor` avec couloir).
4. **« Annuler » ou coupure du trainer pendant que la porte est ouverte sur le monde** : attendu : porte qui redescend, canevas de la route caché, route qui cesse de dessiner, accueil intact (tâche 5, test).
5. **Départ derrière un ami qui avance pendant l'attente** : attendu : l'ami se voit devant par la porte, la sortie part du point figé à l'ouverture, pas d'un point relu plus tard (tâche 5, test `friend anchor frozen at open`).

---

### Task 1 : Mesure des deux scènes ensemble (jetable)

But : savoir si Pixel 9 et iPhone 13 tiennent les deux moteurs qui dessinent ensemble, et fixer `PORTAL_MAX_FRAME_MS`. Rien de ce code ne reste.

**Files :** Create (puis supprimer) : `src/composition/portal-probe-spike.ts` ; Modify (puis rétablir) : `src/composition/departure.ts`.

- [ ] **Step 1 :** si l'URL contient `?mesure-porte`, une fois `whenPrepared(w.rideViews)` résolu : rendre visible `#view` sous `#garage-canvas` (section Sortie affichée, tout sauf le canevas en `visibility:hidden`, `z-index` sous l'accueil), `w.rideViews.view.setActive(true)`, garder le garage animé, et afficher en haut à gauche pendant 20 s la moyenne, le 95ᵉ centile et le nombre d'images > 50 ms des deux boucles (`requestAnimationFrame`).
- [ ] **Step 2 :** commit `spike: mesure des deux scènes ensemble (à retirer)`, push SSH : l'aperçu Cloudflare de la branche se construit.
- [ ] **Step 3 :** demander à Tom d'ouvrir l'aperçu avec `?mesure-porte` sur Pixel 9, iPhone 13, iPad et ordinateur (garage animé, accueil en paysage), et de relever les chiffres. **Attendre ses chiffres.**
- [ ] **Step 4 :** décider : si le 95ᵉ centile reste ≤ 33 ms partout, `PORTAL_MAX_FRAME_MS = 40` ; sinon, essayer la route en `setPixelRatio(1)` pendant le départ et remesurer ; si ça ne tient toujours pas sur un appareil, ce sera le repli pour lui. Noter les chiffres dans `docs/performance.md` (section « Porte sur le monde »).
- [ ] **Step 5 :** retirer le spike (`git revert`), commit.

### Task 2 : Transformation garage → monde et repères de la porte (pur)

**Files :** Create : `src/domain/garage/portal.ts`, `src/domain/garage/portal.test.ts`.

**Interfaces — Produces :**
```ts
export interface GaragePose { x: number; z: number; yaw: number }          // yaw 0 regarde +z (convention du metteur en scène)
export interface WorldAnchor { x: number; y: number; z: number; heading: number } // avant = (cos h, sin h) (forwardOf)
export interface Vec3 { x: number; y: number; z: number }
export interface Placement { garage: GaragePose; world: WorldAnchor }
export const DOOR_PLANE_Z = -1.98;          // plan de la porte (layout.ts : door z -2..-1.96)
export const RIDER_CLEAR_M = 0.95;          // demi-longueur vélo + marge : tout entier dehors
export const CAMERA_CLEAR_M = 0.1;          // la caméra a passé la porte
export function passagePose(): GaragePose;  // { x: SPOTS.exit.x, z: DOOR_PLANE_Z - CHASE_BACK_M - CAMERA_CLEAR_M, yaw: Math.PI }
export function toWorld(p: Placement, v: Vec3): Vec3;          // y monde = world.y + v.y
export function yawToHeading(p: Placement, yaw: number): number;
export function riderOutside(z: number): boolean;              // z <= DOOR_PLANE_Z - RIDER_CLEAR_M
export function cameraOutside(cameraZ: number): boolean;       // cameraZ <= DOOR_PLANE_Z - CAMERA_CLEAR_M
```
`CHASE_BACK_M` vient de `render/core/ride-feel.ts` : le recopier en constante du domaine (`CHASE_BACK_M = 4.4`) avec un test qui vérifie l'égalité dans `src/render/core/ride-feel.test.ts` (le domaine n'importe pas `render`).

- [ ] **Step 1 : tests qui échouent** dans `portal.test.ts` :
  - `toWorld maps the passage pose onto the anchor` : `toWorld(p, {x: g.x, y: 0, z: g.z})` ≈ `{x: w.x, y: w.y, z: w.z}` (à 1e-9), pour une ancre `{x: 120, y: 35, z: -40, heading: 0.7}`.
  - `forward in the garage is forward on the road` : un point 1 m devant (`x + sin yaw, z + cos yaw`) arrive à `w + (cos h, sin h)`.
  - `distances are kept` : deux points du garage à 3,2 m l'un de l'autre restent à 3,2 m.
  - `yawToHeading(p, p.garage.yaw) === p.world.heading` (modulo 2π), et un quart de tour à gauche reste un quart de tour à gauche.
  - `passage pose` : `passagePose().z` ≈ `-6.48`, `x === 1.875`, et `cameraOutside(passagePose().z + CHASE_BACK_M)` vrai, `cameraOutside(passagePose().z + CHASE_BACK_M + 0.2)` faux.
  - `riderOutside(-2.9)` vrai, `riderOutside(-2.5)` faux.
  - `cameraStaysAboveRoad` (Review Focus 1) : pour la pose du garage au repos (`garageCamera(16/10)`), `toWorld` donne une hauteur ≥ `world.y + 1` : la caméra n'est jamais sous la route de départ.
- [ ] **Step 2 :** `npx vitest run src/domain/garage/portal` → FAIL (module absent).
- [ ] **Step 3 :** implémenter `portal.ts` (rotation autour de la verticale : angle = angle du cap monde − angle de l'avant du garage, translation pour que la pose de passage tombe sur l'ancre).
- [ ] **Step 4 :** `npx vitest run src/domain/garage/portal src/render/core/ride-feel` → PASS.
- [ ] **Step 5 :** commit `feat(garage): la transformation du garage vers le monde`.

### Task 3 : `RideView` dessine le départ sur commande

**Files :** Modify : `src/render/ride-view.ts` ; Create : `src/render/ride-departure.ts`, `src/render/ride-departure.test.ts` (calculs sans GPU).

**Interfaces — Consumes :** `WorldAnchor`, `Vec3` (tâche 2). **Produces :**
```ts
// src/render/ride-departure.ts
export interface DepartureFrame {
  camera: { position: Vec3; target: Vec3; fovDeg: number };
  /** Avatar de la route : caché tant que le personnage est dans le garage. */
  rider: { visible: boolean; position: Vec3; heading: number; cadenceRpm: number; speedMs: number };
}
// RideView
departureAnchor(): WorldAnchor;                         // la place de l'avatar au point 0, couloir et surface compris, cap de la route
drawDeparture(f: DepartureFrame, dtS: number): void;    // une image : monde animé (autres coureurs, eau…), caméra et avatar imposés ; la sortie n'avance pas (dist, chrono, distance inchangés)
endDeparture(): void;                                   // l'image suivante de la boucle normale reprend à dist 0, caméra déjà sur camTarget (cameraReady = true, fov = FOV_BASE), avatar visible
```
- [ ] **Step 1 : tests qui échouent** (`ride-departure.test.ts`, fonctions pures extraites de `place`/`follow`) :
  - `anchorAt(point, lane, surfaceLift)` : avec un couloir de 1,2 m, l'ancre est décalée de 1,2 m sur `sideOf(heading)` (Review Focus 3), y = route + lift.
  - `chaseCameraAt(anchor, pose: ChaseStart)` == la caméra que `follow` pose à la première image (`camTarget` + `look`) pour la même ancre : position à `CHASE_BACK_M` derrière, `CHASE_UP_M` au-dessus, visée `lookHeight`.
- [ ] **Step 2 :** `npx vitest run src/render/ride-departure` → FAIL.
- [ ] **Step 3 :** implémenter `anchorAt`, `chaseCameraAt` dans `ride-departure.ts` ; les faire utiliser par `place`/`follow` (pas de calcul en double) ; ajouter `departureAnchor`, `drawDeparture`, `endDeparture` à `RideView` (`drawDeparture` réutilise le corps de `frame` sans avancer `dist`, sans `follow`, sans `governor`, et rend toujours — pas de `pacer` ; la boucle `requestAnimationFrame` propre à la vue reste arrêtée pendant le départ). `departurePose()` reste, utilisé par la caméra du garage.
- [ ] **Step 4 :** `npx vitest run src/render` → PASS ; `npx tsc --noEmit` propre.
- [ ] **Step 5 :** commit `feat(sortie): la vue de la route dessine le départ du garage`.

### Task 4 : Le garage s'ouvre sur ce qui est dessous

**Files :** Modify : `src/render/core/renderer.ts`, `src/render/garage/garage-view.ts`, `src/render/garage/garage-outside.test.ts` ; `src/domain/garage/director.ts`, `src/domain/garage/director.test.ts`.

**Interfaces — Produces :**
```ts
// renderer.ts
createRenderer(canvas: HTMLCanvasElement, forceWebGL?: boolean, opts?: { alpha?: boolean }): Promise<RendererHandle>
// GarageView
export type PortalState = 'off' | 'closed' | 'open';
setPortal(s: PortalState): void;   // off : comme aujourd'hui. closed : porte baissée (même levée pour les amis), dehors générique caché, éblouissement coupé. open : la porte se lève, fond et ouverture transparents (clear alpha 0, scene.background null), rien du dehors.
setRiderHidden(on: boolean): void; // personnage et vélo détaché cachés (l'avatar de la route a pris le relais)
cameraFrame(): CameraFrame;        // le cadrage de la dernière image (position, visée, champ)
// GarageFrame (director.ts) : `gone` n'arrive plus à OUT_Z mais quand z <= passagePose().z ; OUT_Z disparaît.
```
- [ ] **Step 1 : tests qui échouent** (`director.test.ts`) :
  - `go() rides out until the passage` : après `go()`, aucun événement `gone` tant que `z > passagePose().z` ; `gone` à `z <= passagePose().z` ; `chase === 1` à ce moment (vélo et course à pied, `RUN_OUT_MAX` compris).
  - `x stays on the exit line` : pendant `ride`, `x === SPOTS.exit.x`.
- [ ] **Step 2 :** `npx vitest run src/domain/garage` → FAIL.
- [ ] **Step 3 :** dans le metteur en scène, remplacer `OUT_Z` par `passagePose().z`. Dans `GarageView` : `alpha: true` au moteur du garage ; `setPortal`, `setRiderHidden`, `cameraFrame` ; en `open`, `doorLift` monte même sans `doorOpen`, `outside.group.visible = false`, `glow` reste 0. Le chemin `off` ne change en rien (la PR #151 y garde décor et blanc).
- [ ] **Step 4 :** `npx vitest run src/domain/garage src/render/garage` → PASS.
- [ ] **Step 5 :** commit `feat(garage): la porte s'ouvre sur ce qui est dessous`.

### Task 5 : Le relais : porte sur le monde, seuil, passage

**Files :** Create : `src/app/door-portal.ts`, `src/app/door-portal.test.ts` ; Modify : `src/app/garage-departure.ts`, `src/app/garage-departure.test.ts`, `src/app/garage-stage.ts`.

**Interfaces — Consumes :** tâches 2 à 4. **Produces :**
```ts
// door-portal.ts — à chaque image du garage, ce que la route doit dessiner
export class DoorPortal {
  constructor(placement: Placement);
  /** L'image de la route pour l'image du garage ; `riderOut` : l'avatar de la route a pris le relais ; `cameraOut` : passage. */
  frame(f: GarageFrame, camera: CameraFrame, cadenceRpm: number): { ride: DepartureFrame; riderOut: boolean; cameraOut: boolean };
}
// garage-departure.ts — DepartureDeps gagne :
portal?(): PortalDeps | undefined;   // undefined : pas de porte sur le monde (repli)
export interface PortalDeps {
  /** Les deux scènes ensemble, porte fermée, ~0,5 s : vrai si le 95e centile des images ≤ PORTAL_MAX_FRAME_MS. */
  probe(): Promise<boolean>;
  /** Canevas de la route sous le garage, ancrage figé (derrière l'ami s'il y en a un), garage en `open`. */
  open(): void;
  /** Porte qui redescend, canevas de la route caché, la route ne dessine plus. */
  close(): void;
}
export const PORTAL_PROBE_MS = 500;
export const PORTAL_MAX_FRAME_MS = 40; // valeur fixée à la tâche 1
```
Déroulé dans `GarageDeparture` avec porte : `begin` → stage `depart` (garage en `closed`) ; `worldReady` → `probe()` ; vrai → `open()`, la ligne passe à « Pédale pour partir » ; faux → garage en `off` (départ animé de la PR #151, avec blanc). `leave` avec porte : pas de `white.fadeIn` ; `await stage.go()` se tient au passage (`gone`) ; puis, dans la même image, `enterRide()` (Sortie, `startRide`, `endDeparture`) et garage libéré. `GarageStage` : `afterFrame` reçoit l'image et le cadrage, et `go()` se tient à `gone` (déjà le cas, maintenant au passage).

- [ ] **Step 1 : tests qui échouent** :
  - `door-portal.test.ts` : `rider hidden while inside` (z = -1.5 → `ride.rider.visible` faux) ; `rider shown at the threshold` (z = -2.95 → vrai, position = `toWorld` du personnage, cap = `yawToHeading`) ; `camera mapped` (position et visée = `toWorld` du cadrage, `fovDeg` recopié) ; `cameraOut` au passage.
  - `garage-departure.test.ts` : `door stays closed until world ready and probe` (pas d'`open` avant) ; `probe fails → classic path with white` ; `probe ok → no white, enterRide after stage.go` (`white.fadeIn` jamais appelé) ; `cancel while open closes the portal` (Review Focus 4 : `close` appelé, `calmWorld` appelé) ; `trainer lost while open closes the portal` ; `friend anchor frozen at open` (Review Focus 5 : `open` reçoit la position de l'ami au moment de l'ouverture, et `enterRide` part de celle-là même si l'ami a avancé).
- [ ] **Step 2 :** `npx vitest run src/app/door-portal src/app/garage-departure` → FAIL.
- [ ] **Step 3 :** implémenter `DoorPortal` et les changements de `GarageDeparture` et `GarageStage`.
- [ ] **Step 4 :** `npx vitest run src/app` → PASS.
- [ ] **Step 5 :** commit `feat(garage): la porte s'ouvre sur la route, le relais au seuil`.

### Task 6 : Branchement et interface

**Files :** Create : `src/ui/ride/ride-underlay-view.ts`, `src/ui/ride/ride-underlay-view.test.ts` ; Modify : `src/composition/departure-kit.ts`, `src/composition/garage-kit.ts`, `src/ui/home/home.css`, la feuille de la Sortie qui place `#view`, `src/ui/home/departure-view.ts`.

**Interfaces — Produces :**
```ts
export class RideUnderlayView {   // la section Sortie montrée sous l'accueil, canevas seul
  show(): void;  // [data-view=sortie] visible, z-index sous l'accueil, tout sauf #view en visibility:hidden, sans changer de route (hash)
  hide(): void;
}
```
- [ ] **Step 1 : test qui échoue** (`ride-underlay-view.test.ts`, jsdom) : `show` rend la section visible avec la classe `ride-underlay`, ne touche pas `location.hash` ; `hide` rétablit `hidden`.
- [ ] **Step 2 :** `npx vitest run src/ui/ride/ride-underlay-view` → FAIL.
- [ ] **Step 3 :** implémenter la vue et la CSS (`.ride-underlay` ; les deux canevas au même rectangle plein écran pendant le départ, encoche comprise). Dans `departure-kit.ts` : `portal()` rend `undefined` si la scène n'est pas animée ou en mouvements réduits ; sinon `probe` (les deux dessinent, porte fermée, mesure des durées), `open` (fige l'ancrage : `departureAnchor()` après `journey.placeAt` derrière l'ami s'il y en a un ; `RideUnderlayView.show()` ; garage `setPortal('open')`), `close`. `afterFrame` du `GarageStage` → `DoorPortal.frame` → `rideView.drawDeparture` ; au seuil, `garageView.setRiderHidden(true)`. Au départ (`go`), les boutons de l'accueil s'effacent (`.home[data-leaving]`, fondu 300 ms) ; après le passage, le HUD de la Sortie apparaît en fondu (400 ms). Le blanc n'est plus utilisé sur ce chemin.
- [ ] **Step 4 :** `npx vitest run src` → PASS ; `npm run lint` ; `npx tsc --noEmit`.
- [ ] **Step 5 :** commit `feat(garage): la route sous le garage pendant le départ`.

### Task 7 : E2e, nouveauté, budget, PR

**Files :** Modify : `tools/e2e/scenarios/garage.cjs`, `src/domain/whatsnew/catalog/2026-12-08-garage-vers-route.ts` (si son texte ne dit plus vrai), PR #151.

- [ ] **Step 1 :** dans `garage.cjs` (CI : chemin de repli), garder les étapes existantes et ajouter : pendant `ride-underlay` (forcé par `globalThis.__moulinetteDeparture` en dev : appeler `RideUnderlayView.show()` via un crochet de dev), le rectangle de `#view` égale celui de `#garage-canvas` à 1 px près, et égale celui de `#view` une fois sur `#sortie` (Review Focus 2). Le scénario ouvre sa page par `openPage` (profil appliqué).
- [ ] **Step 2 :** `npx vitest run src/domain/whatsnew --experimental.fsModuleCache=false` → PASS.
- [ ] **Step 3 :** `npm run build` et contrôle du budget de lancement (≤ 165 Kio).
- [ ] **Step 4 :** push SSH sur `garage-vers-sortie` ; mettre à jour la description de la PR #151 : la porte sur le monde, ce que la CI couvre (repli, rectangles), ce qui se vérifie sur l'appareil — **chaque monde et chaque point de départ** sur Pixel 9, iPhone 13, iPad, ordinateur : vue propre par la porte, relais au seuil sans saut, passage sans saut, cadence.
- [ ] **Step 5 :** lire le résultat de la CI ; corriger jusqu'au vert sur les cinq profils.
