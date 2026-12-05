# La foulée du coureur : plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Une foulée de course élancée, qui s'ouvre avec la vitesse sans que les pieds glissent.

**Architecture:** `run-pose.ts` (pur) fabrique une `GaitShape` pour une vitesse, entre une allure de footing et une allure rapide, et en déduit la part du cycle au sol. `Runner` précalcule cinq allures et mélange les deux voisines de la vitesse du moment.

**Tech Stack:** TypeScript, three.js, Vitest (à lancer depuis PowerShell), Playwright (`tools/e2e`).

**Spec:** [docs/design/foulee.md](../../design/foulee.md)

## Global Constraints

- Marche, arrêt, cycliste, garage, `runner.glb` et `solveBindPose` inchangés (l'instantané de `run-pose.test.ts` ne bouge pas).
- `run-pose.ts` sans three.js ; couches respectées (`render` peut importer `domain`).
- Os à longueur constante, aucun pied sous le sol, aucun saut de pose.
- Pieds au sol : écart de longueur de foulée de 10 % au plus entre 2,5 et 5 m/s à cadence usuelle (`estimatedCadence(v, 'run', 1.75)`).
- Commits terminés par `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Travail dans le worktree `zwift-2-foulee` (`npm ci` d'abord).

## Review Focus

- Vitesse hors plage (footing très lent à 5 km/h couru, sprint à 25 km/h) : la foulée reste à l'allure la plus proche, jambes à portée.
- Vitesse qui varie en continu : pas de saut de pose au passage d'un palier précalculé.
- Passage course → marche → arrêt, vitesse tombant à 0 : la jambe garde l'allure de course d'avant pendant le fondu.
- Vitesse absente ou `NaN` : allure de footing, pas de pose cassée.
- Cadence 0 en courant (capteur muet) : la foulée s'arrête sans erreur.

---

### Task 1 : les allures de course dans `run-pose.ts`

**Files:** Modify `src/render/riders/run-pose.ts` ; Test `src/render/riders/run-pose.test.ts`

**Interfaces — Produces:**
- `JOG_SPEED_MS = 2.5`, `FAST_SPEED_MS = 5`, `RUN_SPEEDS: readonly number[] = [2.5, 3.125, 3.75, 4.375, 5]`
- `runShapeAt(speedMs: number): GaitShape` : vitesse bornée à `[2.5, 5]` (`NaN` → 2.5) ; tous les champs interpolés linéairement entre deux constantes privées footing et rapide ; puis `stance = clamp((reach + push) / (v * 120 / estimatedCadence(v, 'run', 1.75)), 0.22, 0.42)`.
- `runLevelAt(speedMs: number): { low: number; high: number; t: number }` : indices dans `RUN_SPEEDS` et poids de `high` (bornés ; `NaN` → `{low: 0, high: 1, t: 0}`).
- `RUN_SHAPE` disparaît. `GaitShape` peut gagner des champs facultatifs (trajectoire du pied, balancier arrière) tant que `WALK_SHAPE` donne les mêmes poses.

Valeurs de départ, à ajuster pour passer les tests puis à l'œil :

| Champ | Footing | Rapide |
|---|---|---|
| reach / push (m) | 0.22 / 0.42 | 0.30 / 0.62 |
| lift (m) | 0.30 | 0.55 |
| toeOff | 50° | 62° |
| hipHeight / bounce (m) | 0.915 / 0.030 | 0.915 / 0.035 |
| lean | 7° | 12° |
| armSwing / armBias | 30° / −10° | 48° / −14° |
| elbow / elbowSwing | 88° / 8° | 85° / 18° |
| twist | 6° | 9° |

- [ ] **Step 1 : tests.** La boucle existante passe sur `[['footing', runShapeAt(2.5)], ['intermédiaire', runShapeAt(3.6)], ['rapide', runShapeAt(5)], ['marche', WALK_SHAPE]]`, les autres usages de `RUN_SHAPE` sur `runShapeAt(2.5)`. Ajouter, avec les aides `kneeFlex(pose)` (angle du genou gauche en degrés, 0 = tendu) et `hipExtension(pose, g)` (`-(atan2(cuisse.z, -cuisse.y) en degrés + g.lean en degrés)`) :

```ts
const J = runShapeAt(2.5), F = runShapeAt(5);
it('à l’appui, le genou plie sans que le coureur s’assoie', () => {
  for (const g of [J, F]) {
    const k = kneeFlex(solveStridePose(g.stance / 2, g));
    expect(k).toBeGreaterThan(35); expect(k).toBeLessThan(47);
  }
});
it('à la poussée, la jambe s’étend loin derrière', () => {
  expect(hipExtension(solveStridePose(J.stance, J), J)).toBeGreaterThanOrEqual(10);
  expect(hipExtension(solveStridePose(F.stance, F), F)).toBeGreaterThanOrEqual(17);
});
it('vite : talon près de la fesse, genou plus haut, bras plus loin derrière, buste plus penché, plus long en l’air', () => {
  const max = (g, f) => Math.max(...phases.map((p) => f(solveStridePose(p, g))));
  expect(max(F, kneeFlex)).toBeGreaterThanOrEqual(120);
  expect(max(J, kneeFlex)).toBeGreaterThanOrEqual(85);
  expect(max(J, kneeFlex)).toBeLessThan(max(F, kneeFlex));
  expect(max(F, (p) => p.joints.knee_l.y)).toBeGreaterThan(max(J, (p) => p.joints.knee_l.y) + 0.05);
  expect(max(F, (p) => p.joints.shoulder_l.z - p.joints.wrist_l.z)).toBeGreaterThan(max(J, (p) => p.joints.shoulder_l.z - p.joints.wrist_l.z));
  expect(F.lean).toBeGreaterThan(J.lean);
  expect(0.5 - F.stance).toBeGreaterThan(0.5 - J.stance);
});
it('la foulée s’allonge avec la vitesse et les pieds ne glissent pas', () => {
  let prev = 0;
  for (let v = 2.5; v <= 5.0001; v += 0.125) {
    const s = strideLength(runShapeAt(v));
    expect(s).toBeGreaterThan(prev); prev = s;
    expect(Math.abs(s / ((v * 120) / estimatedCadence(v, 'run', 1.75)) - 1)).toBeLessThanOrEqual(0.1);
  }
});
it('hors de la plage ou sans vitesse : l’allure la plus proche', () => {
  expect(runShapeAt(1.4)).toEqual(runShapeAt(2.5));
  expect(runShapeAt(7)).toEqual(runShapeAt(5));
  expect(runShapeAt(NaN)).toEqual(runShapeAt(2.5));
  expect(runLevelAt(NaN)).toEqual({ low: 0, high: 1, t: 0 });
  expect(runLevelAt(7)).toEqual({ low: 3, high: 4, t: 1 });
  expect(runLevelAt(3.4375)).toEqual({ low: 1, high: 2, t: 0.5 });
});
it('d’un palier à l’autre, les chevilles ne sautent pas', () => {
  for (const ph of phases) for (let i = 1; i < RUN_SPEEDS.length; i++) {
    const a = solveStridePose(ph, runShapeAt(RUN_SPEEDS[i - 1]!)).joints.ankle_l;
    const b = solveStridePose(ph, runShapeAt(RUN_SPEEDS[i]!)).joints.ankle_l;
    expect(dist(a, b)).toBeLessThan(0.2);
  }
});
```

La longueur « d'un adulte » devient `strideLength(J) > 1.7` et `strideLength(F) > 3`.

- [ ] **Step 2 :** `npx vitest run src/render/riders/run-pose` (PowerShell) : échec, `runShapeAt` absent.
- [ ] **Step 3 :** implémenter ; mettre à jour le commentaire d'en-tête du fichier.
- [ ] **Step 4 :** même commande : tout passe, instantané inchangé.
- [ ] **Step 5 :** commit `Foulée : allures de footing et rapide, selon la vitesse`.

### Task 2 : le coureur suit la vitesse

**Files:** Modify `src/render/riders/runner.ts`, `src/render/ride-view.ts` (appel `this.runner.animate`) ; Test `src/render/riders/runner.test.ts` (nouveau)

**Interfaces — Consumes:** Task 1. **Produces:** `Runner.animate(dtS: number, cadenceSpm: number, gait: Gait, speedMs: number): void`.

- [ ] **Step 1 : test.** `fakeAvatar()` : un `THREE.Group` portant un `Object3D` nommé `b.bone` pour chaque `b` de `SKELETON`. Assertions :
  - deux coureurs à même phase (`animate(0.2, 170, 'run', v)`, v = 2.5 puis 5) : le quaternion de la cuisse gauche diffère (`angleTo > 0.05`) ;
  - après `animate(2, 0, 'run', 5)` puis `animate(0.01, 0, 'stand', 0)`, la cuisse gauche a bougé de moins de `0.1` rad (l'allure rapide est gardée pendant le fondu) ;
  - `animate(0.1, 0, 'run', NaN)` : tous les quaternions restent finis.
- [ ] **Step 2 :** `npx vitest run src/render/riders/runner` : échec.
- [ ] **Step 3 :** tables `run: PoseTable[]` (une par `RUN_SPEEDS`) ; échantillonnage de la course = mélange de `runLevelAt(this.runSpeed)` pour les quaternions et la racine ; `runSpeed` n'est mis à jour que si `gait === 'run'` et la vitesse est finie. `ride-view.ts` passe `speedMs`.
- [ ] **Step 4 :** `npx vitest run src/render src/domain/run`, `npm run lint`, `npm run build` : passent, budget de lancement compris.
- [ ] **Step 5 :** commit `Coureur : la foulée s'ouvre avec la vitesse`.

### Task 3 : jugement à l'œil, nouveauté, e2e, PR

**Files:** Create `src/domain/whatsnew/catalog/2026-12-05-foulee-coureur.ts` ; Modify `tools/e2e/scenarios/run.cjs`, `docs/design/foulee.md` (si un repère a changé)

- [ ] **Step 1 :** captures de profil (page d'essai non versionnée, scratchpad) à 9, 13 et 18 km/h, 4 phases, avant (`origin/main`) et après ; ajuster les valeurs de la table de la Task 1 ; relancer ses tests.
- [ ] **Step 2 :** entrée `kind: 'improved'`, `icon: 'run'`, titre `Une foulée plus élancée`, texte `En courant, ton coureur allonge sa foulée à mesure que tu accélères : grands pas, talon haut et bras actifs quand ça va vite.`
- [ ] **Step 3 :** dans `run.cjs`, après la course à 10 km/h : `setBelt(16)`, attendre l'allure `3:45` au HUD, capture `shot('course-rapide')`, aucune erreur de page.
- [ ] **Step 4 :** `npx vitest run src/domain/whatsnew --experimental.fsModuleCache=false` puis `npx vitest run` : passent.
- [ ] **Step 5 :** commit, push, PR vers `main` ; la CI joue les e2e sur les cinq profils ; montrer les images avant/après.
