# Plan : dépassements doux, chacun de son côté

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Personne ne roule sur la voie d'en face, et doubler se fait en douceur.

**Architecture:** `PassingPlanner` ne garde que « qui double qui » ; deux pièces pures l'entourent : `lane-fit` (la place voulue de chacun dans la voie) et `LaneMotion` (le mouvement vers cette place). Le rendu oriente et penche le vélo d'après la vitesse latérale, et la caméra suit le déport à moitié.

**Tech Stack:** TypeScript, three.js, vitest, Playwright (CI).

**Spec:** [docs/superpowers/specs/2026-12-23-depassements-doux-design.md](../specs/2026-12-23-depassements-doux-design.md)

## Global Constraints

- Centre du vélo jamais à gauche de −0,4 m (`LEFT_LIMIT_M`), jamais à droite de −2,9 m (`RIGHT_EDGE_M`), qu'il y ait quelqu'un en face ou non.
- Placement à l'image seulement : physique, vitesses, aspiration, protocole inchangés.
- Superposition seulement quand la voie est pleine. Courbe de déport de 1,5 à 2 s environ, **sans anticipation** : on reste dans la roue et on déboîte au dernier moment.
- Couches : `domain` sans DOM ni import de `render` ; rien dans `main.ts`.
- Tests unitaires, lint et `tsc` en local ; e2e **sur la CI seulement**, cinq profils (`desktop`, `mac`, `pixel9`, `iphone13`, `ipad`).
- Branche `claude/eloquent-wozniak-fs6dnl` ; pas de PR sans demande.

## Review Focus

1. Deux coureurs à la même allure dont l'ordre s'inverse de quelques centimètres (gigue réseau) : aucune oscillation (tâche 3).
2. Un coureur qui part en plein dépassement : les autres reviennent en douceur, sans saut (tâche 3).
3. Onglet qui reprend (pas de 0,1 s) : ni dépassement de la limite ni oscillation (tâche 2).
4. 16 coureurs au même point à l'arrêt (ligne de départ) : tous dans la voie, immobiles une fois placés (tâche 3).
5. Vitesse qui tremble autour du seuil de rattrapage (0,4 m/s) : pas de va-et-vient (tâche 3).

---

### Tâche 1 : la place de chacun dans la voie

**Files:** Create `src/domain/sim/lane-fit.ts`, `src/domain/sim/lane-fit.test.ts`

**Interfaces — Produces:**
- `PASS_STEP_M = 1.1`, `LEFT_LIMIT_M = -0.4`, `RIGHT_EDGE_M = -2.9`
- `fitLanes(base: ReadonlyMap<number, number>, passing: ReadonlyMap<number, ReadonlySet<number>>): Map<number, number>` (`passing` : doubleur → ceux qu'il double)

- [ ] **Step 1 : tests**

```ts
const fit = (base: number[], links: [number, number][]) => { /* numéros 1..n, `links` = [doubleur, doublé] ; renvoie [...valeurs] arrondies au cm */ };
it('déporte le doubleur d’un pas', () => expect(fit([-1.6, -1.6], [[1, 2]])).toEqual([-0.5, -1.6]));
it('serre le doublé à droite quand la ligne centrale est atteinte', () => expect(fit([-1.6, -0.96], [[1, 2]])).toEqual([-0.4, -1.5]));
it('tient à trois de front', () => expect(fit([-1.6, -1.6, -1.6], [[1, 2], [2, 3]])).toEqual([-0.4, -1.5, -2.6]));
it('répartit à six, sans sortir de la voie', () => expect(fit(Array(6).fill(-1.6), [[1,2],[2,3],[3,4],[4,5],[5,6]])).toEqual([-0.4, -0.9, -1.4, -1.9, -2.4, -2.9]));
it('ne boucle pas sur deux coureurs qui se doublent l’un l’autre', () => { for (const v of fit([-1.6, -1.6], [[1, 2], [2, 1]])) expect(v).toBeLessThanOrEqual(LEFT_LIMIT_M); });
```

- [ ] **Step 2 :** `npx vitest run src/domain/sim/lane-fit` → échec (module absent).
- [ ] **Step 3 : implémenter.** Pour chaque coureur : `below` = plus longue chaîne de doublés sous lui, `above` = plus longue chaîne de doubleurs au-dessus (garde contre les boucles) ; `step = min(PASS_STEP_M, (LEFT_LIMIT_M − RIGHT_EDGE_M) / (below + above))` (0 si les deux sont nuls). En commençant par les doublés : `voulu = max(base, place(doublé) + step)`, borné à `[RIGHT_EDGE_M + below × step, LEFT_LIMIT_M − above × step]`.
- [ ] **Step 4 :** tests verts.
- [ ] **Step 5 :** commit `feat: la place de chacun tient dans sa voie`.

### Tâche 2 : le mouvement doux

**Files:** Create `src/domain/sim/lane-motion.ts`, `src/domain/sim/lane-motion.test.ts`

**Interfaces — Produces:** `class LaneMotion { constructor(startM: number); get offsetM(): number; get velocityMs(): number; step(dtS: number, targetM: number, restM: number): void }`

- [ ] **Step 1 : tests** (départ −1,6, `dt = 1/60` sauf mention)
  - `part sans à-coup` : un pas vers −0,5 → `Math.abs(velocityMs) < 0.05`.
  - `arrive en moins de 2 s, pas avant 0,8 s` : à 0,8 s `offsetM < -0.6` ; à 1 s `offsetM > -0.9` (assez écarté avant la roue) ; à 2 s `offsetM` à moins de 0,06 de −0,5 ; jamais au-delà de −0,49.
  - `reste sous la ligne avec des pas de 0,1 s` : vers −0,4, 50 pas → toujours `<= -0.4`, et final à moins de 0,02.
  - `attend avant de se rabattre` : installé à −0,5 puis cible = repos = −1,6 : à 0,7 s `>= -0.51` ; à 3,5 s à moins de 0,1 de −1,6.
  - `ne change pas d'avis` : installé à −0,5, cible alternée −0,5 / −1,6 toutes les 0,3 s pendant 6 s → toujours `> -0.6`.
- [ ] **Step 2 :** échec attendu.
- [ ] **Step 3 : implémenter.** Cible lissée (premier ordre, 4 /s) puis ressort à amortissement critique, raideur 4 /s (départ sans à-coup : accélération nulle au premier instant), vitesse bornée à 1,5 m/s, place bornée à `[RIGHT_EDGE_M, LEFT_LIMIT_M]` (vitesse annulée à la borne). Une cible plus proche de `restM` que la cible tenue (de plus de 5 cm) n'est adoptée qu'après 0,8 s d'affilée ; les autres le sont tout de suite.
- [ ] **Step 4 :** tests verts. **Step 5 :** commit `feat: un déport en courbe douce`.

### Tâche 3 : le planificateur

**Files:** Modify `src/domain/sim/passing.ts`, `src/domain/sim/passing.test.ts`, `src/render/riders/traffic.ts`

**Interfaces — Consumes:** `fitLanes`, `LaneMotion`. **Produces:**
- `PassingPlanner.update(dtS, riders)` inchangé ; `PassingPlanner.driftOf(id: number): number` (m/s, positif à gauche ; 0 si inconnu)
- `alongOf(a: PassingRider, b: PassingRider): number | undefined` remplace `pairOf` (même route **et** même sens)
- `Traffic.driftOf(slot: number): number`, `Traffic.selfDrift: number`

- [ ] **Step 1 : adapter et ajouter les tests**
  - Supprimer la notion « en face » ; `ne va pas sur la voie d'en face` devient : avec et sans coureur en face, toutes les places `<= LEFT_LIMIT_M` à chaque pas (cas à trois de front, `noContact` conservé).
  - `reste dans la roue jusqu'au dernier moment` : suiveur à 9 m/s derrière un meneur à 8 → tant que `along > 3` la place reste −1,6 ; dès que `along <= 1.8`, écart en travers `>= 0.6`.
  - `alongOf` : virage serré reconnu dans le même sens ; `undefined` pour un sens contraire, un lacet, un croisement, un pont.
  - `sépare deux coureurs côte à côte à la même allure` : même `x`, même vitesse, même base → après 3 s, écart `>= 0.8`.
  - `garde l'ordre malgré la gigue` : deux côte à côte, `x` de l'un décalé de ±5 cm à chaque pas pendant 5 s → après 2 s, chaque place varie de moins de 5 cm.
  - `ne fait pas de va-et-vient au seuil de rattrapage` : vitesse du suiveur alternée 8,35 / 8,45 m/s contre 8 → la place change de sens au plus 2 fois.
  - `16 coureurs au même point à l'arrêt` : toutes les places dans `[RIGHT_EDGE_M, LEFT_LIMIT_M]` ; de 5 s à 8 s, aucune ne bouge de plus de 1 cm.
  - `un départ en plein dépassement` : on retire le doublé → entre deux pas, la place du doubleur bouge de moins de 0,03.
  - `un nouveau venu paraît à sa place` : son premier écart vaut sa place voulue, `driftOf` = 0.
- [ ] **Step 2 :** échec attendu.
- [ ] **Step 3 : implémenter.** Retirer `facing`, `limits`, `LEFT_FREE_M`, `LEFT_ONCOMING_M`. Sans anticipation : on lie quand `along <= min(15, 1,8 + rapprochement × 1 s)` (`PASS_LEAD_S = 1`). `shoulder` vaut pour **tous** les coureurs à hauteur (`|along| < 1,8 m` et places voulues à moins de 0,8 m) : celui de derrière double (à égalité, le plus grand numéro), sauf si le doublé le double déjà, même indirectement. `update` : oublier, relâcher, lier, `fitLanes`, puis un `LaneMotion` par coureur (créé à sa place voulue).
- [ ] **Step 4 :** `npx vitest run src/domain/sim src/render/riders` vert.
- [ ] **Step 5 :** commit `fix: plus personne sur la voie d'en face, peloton calme`.

### Tâche 4 : le vélo s'oriente et se penche

**Files:** Create `src/render/riders/road-pose.ts`, `road-pose.test.ts` ; Modify `src/render/riders/others.ts`, `src/render/ride-view.ts` (`place`, `drawDeparture`)

**Interfaces — Consumes:** `Traffic.driftOf`, `Traffic.selfDrift`. **Produces:**
- `steerOf(driftMs: number, speedMs: number): { yawRad: number; leanRad: number }`
- `poseOnRoad(o: THREE.Object3D, at: { x: number; y: number; z: number }, heading: number, riseM: number, bankRad: number, steer: { yawRad: number; leanRad: number }): void`
- `OthersLayer.place(dtS, riders, self, lanes?, keepSlot?, driftOf?: (slot: number) => number)`

- [ ] **Step 1 : tests** : `steerOf(0, 8)` nul ; `steerOf(1.1, 8)` : `yawRad` ≈ `atan2(1.1, 8)`, `leanRad` ≈ 0,088 ; bornes ±12° et ±6° ; à l'arrêt, `steerOf(1, 0).yawRad` ≈ `atan2(1, 4)`. `poseOnRoad` cap 0 (gauche = −z) avec dérive positive : l'avant de l'objet (+Z local) a `z < 0`, son haut aussi.
- [ ] **Step 2 :** échec attendu.
- [ ] **Step 3 : implémenter.** `yaw = atan2(dérive, max(vitesse, 4))`, `lean = dérive × 0,08`, bornés ; `poseOnRoad` : `lookAt` 2 m devant le long de `forwardOf·cos(yaw) + sideOf·sin(yaw)`, puis `rotateZ(−bank − lean)`. La coureuse ou le coureur à pied s'oriente sans se pencher (`leanRad = 0`).
- [ ] **Step 4 :** `npx vitest run src/render` et `npx tsc --noEmit` verts. **Step 5 :** commit `feat: le vélo s'oriente et se penche en doublant`.

### Tâche 5 : la caméra

**Files:** Create `src/render/core/chase-lane.ts`, `chase-lane.test.ts` ; Modify `src/render/ride-view.ts` (`follow`, `departureAnchor`)

**Interfaces — Produces:** `chaseLane(currentM: number, riderM: number, restM: number, dtS: number): number`

- [ ] **Step 1 : tests** : de −1,6, coureur à −0,5, repos −1,6 : après 0,5 s de pas de 1/60, entre −1,35 et −1,2 ; après 10 s, −1,05 à 1 cm près.
- [ ] **Step 2 :** échec attendu.
- [ ] **Step 3 : implémenter.** Cible `rest + 0,5 × (rider − rest)`, suivie à 1,5 /s. Dans `follow`, position et regard partent de `p` décalé de `sideOf(cap) × (camLane − lane)` ; `departureAnchor` remet `camLane = LANE_M`.
- [ ] **Step 4 :** tests et `tsc` verts. **Step 5 :** commit `feat: la caméra accompagne le déport sans glisser avec lui`.

### Tâche 6 : bout en bout, docs, nouveauté, réglage à l'œil

**Files:** Modify `tools/e2e/scenarios/passing.cjs`, `tools/e2e/impact.cjs` (ajouter les quatre nouveaux fichiers à côté de `passing.ts`), `docs/design/depassements.md` ; Create `src/domain/whatsnew/catalog/2026-12-23-depassements-doux.ts`

- [ ] **Step 1 : scénario.** Relever la place par `MutationObserver` sur `data-lane` (une valeur par image). Exiger à chaque phase `max <= -0.4` et jamais plus de 0,2 m entre deux relevés ; ajouter la phase « peloton » (`[{ slot: 2 }, { slot: 7 }, { slot: 8 }]`). Mettre à jour l'en-tête du fichier.
- [ ] **Step 2 : doc.** Réécrire les tables de `depassements.md` d'après la spec et les valeurs ci-dessus.
- [ ] **Step 3 : nouveauté** : `kind: 'improved'`, titre « Des dépassements en douceur », texte « Tu restes dans la roue jusqu'au dernier moment puis tu déboîtes en douceur, ton vélo s'incline dans le mouvement, et personne ne passe plus sur la voie d'en face, même en peloton. », icône `route`.
- [ ] **Step 4 : réglage à l'œil** (skill `design-iteratif`, `scenes-animees`) : suite de captures d'un dépassement seul, puis en peloton, au format iPhone 844 × 390 ; ajuster raideur, angles et caméra ; reporter les valeurs retenues dans les tests et la doc.
- [ ] **Step 5 :** `npx vitest run`, `npm run lint`, `npx tsc --noEmit` verts ; commit, push, puis lancer la CI : `gh api -X POST repos/tomlicha/ma-moulinette/actions/workflows/e2e.yml/dispatches -f ref=claude/eloquent-wozniak-fs6dnl`, et vérifier `passing` et `group` sur les cinq profils.
